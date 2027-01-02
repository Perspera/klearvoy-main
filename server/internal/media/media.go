package media

import (
	"bytes"
	"errors"
	"fmt"
	"image"
	_ "image/jpeg"
	_ "image/png"
	"io"
	"net/http"
	"path/filepath"
	"strings"
	"sync/atomic"
	"time"

	"github.com/deepteams/webp"
	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tools/filesystem"
	"golang.org/x/image/draw"
	_ "golang.org/x/image/webp"
)

const (
	GroupImage    = "image"
	GroupDocument = "document"
	GroupAny      = "any"
)

var allowedImageMIMEs = map[string]bool{
	"image/jpeg": true,
	"image/png":  true,
	"image/webp": true,
}

var allowedDocMIMEs = map[string]bool{
	"application/pdf": true,
	"application/zip": true,
	"application/vnd.openxmlformats-officedocument.wordprocessingml.document": true,
	"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet":       true,
	"application/vnd.openxmlformats-officedocument.presentationml.presentation": true,
	"application/msword":            true,
	"application/vnd.ms-excel":      true,
	"application/vnd.ms-powerpoint": true,
	"application/octet-stream":      false,
}

var allowedImageExts = map[string]bool{
	".jpg":  true,
	".jpeg": true,
	".png":  true,
	".webp": true,
}

var allowedDocExts = map[string]bool{
	".pdf":  true,
	".zip":  true,
	".doc":  true,
	".docx": true,
	".xls":  true,
	".xlsx": true,
	".ppt":  true,
	".pptx": true,
}

// detectMagicMIME inspects the leading bytes using http.DetectContentType plus explicit magic signatures.
func detectMagicMIME(header []byte) string {
	if len(header) >= 12 && string(header[:4]) == "RIFF" && string(header[8:12]) == "WEBP" {
		return "image/webp"
	}
	if len(header) >= 3 && header[0] == 0xFF && header[1] == 0xD8 && header[2] == 0xFF {
		return "image/jpeg"
	}
	if len(header) >= 8 && bytes.Equal(header[:8], []byte{0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A}) {
		return "image/png"
	}
	if len(header) >= 5 && string(header[:5]) == "%PDF-" {
		return "application/pdf"
	}
	if len(header) >= 4 && bytes.Equal(header[:4], []byte{0x50, 0x4B, 0x03, 0x04}) {
		return "application/zip"
	}
	if len(header) >= 8 && bytes.Equal(header[:8], []byte{0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1}) {
		return "application/msword"
	}
	return http.DetectContentType(header)
}

// ValidateMagicBytes validates both extension and leading content bytes against the allowed group.
func ValidateMagicBytes(data []byte, filename string, allowedGroup string) (string, error) {
	if len(data) == 0 {
		return "", fmt.Errorf("empty file rejected")
	}
	head := data
	if len(head) > 512 {
		head = data[:512]
	}
	detected := detectMagicMIME(head)
	ext := strings.ToLower(filepath.Ext(filename))

	isImg := allowedImageMIMEs[detected] && allowedImageExts[ext]
	isDoc := false
	if allowedDocExts[ext] {
		if detected == "application/pdf" && ext == ".pdf" {
			isDoc = true
		} else if detected == "application/zip" && (ext == ".zip" || ext == ".docx" || ext == ".xlsx" || ext == ".pptx") {
			isDoc = true
		} else if detected == "application/msword" && (ext == ".doc" || ext == ".xls" || ext == ".ppt") {
			isDoc = true
		} else if allowedDocMIMEs[detected] {
			isDoc = true
		}
	}

	switch allowedGroup {
	case GroupImage:
		if !isImg {
			return detected, fmt.Errorf("invalid image file %q (detected %s)", filename, detected)
		}
	case GroupDocument:
		if !isDoc {
			return detected, fmt.Errorf("invalid document file %q (detected %s)", filename, detected)
		}
	default:
		if !isImg && !isDoc {
			return detected, fmt.Errorf("unsupported or spoofed file %q (detected %s)", filename, detected)
		}
	}
	return detected, nil
}

const (
	maxImageDimension = 8000
	maxImagePixels    = 25_000_000
	maxImageBytes     = 25 << 20
)

var imageDecodeSem = make(chan struct{}, 2)

// ProcessImage downscales main image to <= 1600px and builds a 600px WebP thumbnail in pure Go.
func ProcessImage(data []byte, filename string) (mainBytes []byte, thumbBytes []byte, mimeType string, err error) {
	detected, err := ValidateMagicBytes(data, filename, GroupImage)
	if err != nil {
		return nil, nil, detected, err
	}
	cfg, _, cfgErr := image.DecodeConfig(bytes.NewReader(data))
	if cfgErr != nil {
		return nil, nil, detected, fmt.Errorf("failed to inspect image dimensions: %w", cfgErr)
	}
	if cfg.Width <= 0 || cfg.Height <= 0 || cfg.Width > maxImageDimension || cfg.Height > maxImageDimension || int64(cfg.Width)*int64(cfg.Height) > maxImagePixels {
		return nil, nil, detected, fmt.Errorf("image dimensions %dx%d exceed safe limits", cfg.Width, cfg.Height)
	}
	imageDecodeSem <- struct{}{}
	defer func() { <-imageDecodeSem }()

	img, _, err := image.Decode(bytes.NewReader(data))
	if err != nil {
		return nil, nil, detected, fmt.Errorf("failed to decode image: %w", err)
	}

	mainImg := resizeMaxDim(img, 1600)
	thumbImg := resizeMaxDim(img, 600)

	mainBytes, err = encodeWebP(mainImg)
	if err != nil {
		return nil, nil, detected, err
	}
	thumbBytes, err = encodeWebP(thumbImg)
	if err != nil {
		return nil, nil, detected, err
	}
	return mainBytes, thumbBytes, "image/webp", nil
}

func replaceExtWithWebP(name string) string {
	ext := filepath.Ext(name)
	base := strings.TrimSuffix(name, ext)
	if strings.TrimSpace(base) == "" {
		base = "image"
	}
	return base + ".webp"
}

func hasTransparentPixels(img image.Image) bool {
	if _, ok := img.(*image.YCbCr); ok {
		return false
	}
	b := img.Bounds()
	stepX := max(1, b.Dx()/64)
	stepY := max(1, b.Dy()/64)
	for y := b.Min.Y; y < b.Max.Y; y += stepY {
		for x := b.Min.X; x < b.Max.X; x += stepX {
			_, _, _, a := img.At(x, y).RGBA()
			if a < 0xFFFF {
				return true
			}
		}
	}
	return false
}

func resizeMaxDim(src image.Image, maxDim int) image.Image {
	b := src.Bounds()
	w, h := b.Dx(), b.Dy()
	if w <= maxDim && h <= maxDim {
		return src
	}
	var nw, nh int
	if w >= h {
		nw = maxDim
		nh = int(float64(h) * float64(maxDim) / float64(w))
	} else {
		nh = maxDim
		nw = int(float64(w) * float64(maxDim) / float64(h))
	}
	if nw < 1 {
		nw = 1
	}
	if nh < 1 {
		nh = 1
	}
	dst := image.NewRGBA(image.Rect(0, 0, nw, nh))
	draw.BiLinear.Scale(dst, dst.Bounds(), src, b, draw.Over, nil)
	return dst
}

func encodeWebP(img image.Image) ([]byte, error) {
	opts := webp.DefaultOptions()
	opts.Quality = 82
	opts.Method = 4
	opts.Lossless = false
	if hasTransparentPixels(img) {
		opts.AlphaCompression = 1
	}
	var buf bytes.Buffer
	if err := webp.Encode(&buf, img, opts); err != nil {
		return nil, fmt.Errorf("failed to encode webp: %w", err)
	}
	return buf.Bytes(), nil
}

func validateUploadedFiles(rec *core.Record, fieldName string, group string) error {
	rawFiles := rec.GetUnsavedFiles(fieldName)
	for _, f := range rawFiles {
		if err := checkPocketBaseFile(f, group); err != nil {
			return err
		}
	}
	return nil
}

func compressUploadedImages(rec *core.Record, fieldName string) error {
	rawFiles := rec.GetUnsavedFiles(fieldName)
	for _, f := range rawFiles {
		r, err := f.Reader.Open()
		if err != nil {
			return fmt.Errorf("VALIDATION_ERROR: cannot read uploaded image %q: %w", f.OriginalName, err)
		}
		raw, readErr := io.ReadAll(io.LimitReader(r, maxImageBytes+1))
		_ = r.Close()
		if readErr != nil {
			return fmt.Errorf("VALIDATION_ERROR: cannot read uploaded image %q: %w", f.OriginalName, readErr)
		}
		if len(raw) > maxImageBytes {
			return fmt.Errorf("VALIDATION_ERROR: uploaded image %q exceeds %dMB limit", f.OriginalName, maxImageBytes>>20)
		}
		mainBytes, _, _, err := ProcessImage(raw, f.OriginalName)
		if err != nil {
			return fmt.Errorf("VALIDATION_ERROR: %w", err)
		}
		nf, err := filesystem.NewFileFromBytes(mainBytes, replaceExtWithWebP(f.OriginalName))
		if err != nil {
			return fmt.Errorf("INTERNAL_ERROR: failed to build processed image: %w", err)
		}
		f.Reader = nf.Reader
		f.Size = nf.Size
		f.Name = nf.Name
		f.OriginalName = nf.OriginalName
	}
	return nil
}

func fieldFilenames(rec *core.Record, fieldName string, multi bool) []string {
	if multi {
		return rec.GetStringSlice(fieldName)
	}
	if v := strings.TrimSpace(rec.GetString(fieldName)); v != "" {
		return []string{v}
	}
	return nil
}

func ensureWebPThumbs(app core.App, rec *core.Record, fieldName string, multi bool) {
	names := fieldFilenames(rec, fieldName, multi)
	if len(names) == 0 {
		return
	}
	fsys, err := app.NewFilesystem()
	if err != nil {
		app.Logger().Warn("ensureWebPThumbs filesystem init failed", "error", err, "collection", rec.Collection().Name, "record", rec.Id)
		return
	}
	defer fsys.Close()

	basePath := rec.BaseFilesPath()
	for _, name := range names {
		if strings.TrimSpace(name) == "" {
			continue
		}
		thumbKey := fmt.Sprintf("%s/thumbs_%s/600x600f_%s", basePath, name, name)
		if exists, err := fsys.Exists(thumbKey); err == nil && exists {
			continue
		}
		origKey := basePath + "/" + name
		br, err := fsys.GetReader(origKey)
		if err != nil {
			app.Logger().Warn("ensureWebPThumbs read failed", "key", origKey, "error", err)
			continue
		}
		raw, readErr := io.ReadAll(io.LimitReader(br, maxImageBytes+1))
		_ = br.Close()
		if readErr != nil {
			app.Logger().Warn("ensureWebPThumbs read body failed", "key", origKey, "error", readErr)
			continue
		}
		if len(raw) > maxImageBytes {
			app.Logger().Warn("ensureWebPThumbs skipped oversize image", "key", origKey, "bytes", len(raw), "limit", maxImageBytes)
			continue
		}
		thumbBytes, procErr := encodeWebPThumbLimited(raw, 600)
		if procErr != nil {
			app.Logger().Warn("ensureWebPThumbs failed", "key", origKey, "error", procErr)
			continue
		}
		if upErr := fsys.Upload(thumbBytes, thumbKey); upErr != nil {
			app.Logger().Warn("ensureWebPThumbs upload failed", "key", thumbKey, "error", upErr)
		}
	}
}

func encodeWebPThumbLimited(raw []byte, maxDim int) ([]byte, error) {
	imageDecodeSem <- struct{}{}
	defer func() { <-imageDecodeSem }()
	img, _, decErr := image.Decode(bytes.NewReader(raw))
	if decErr != nil {
		return nil, decErr
	}
	return encodeWebP(resizeMaxDim(img, maxDim))
}

func checkPocketBaseFile(f *filesystem.File, group string) error {
	r, err := f.Reader.Open()
	if err != nil {
		return fmt.Errorf("VALIDATION_ERROR: cannot read uploaded file %q: %w", f.OriginalName, err)
	}
	defer r.Close()
	buf := make([]byte, 512)
	n, _ := io.ReadFull(r, buf)
	_, err = ValidateMagicBytes(buf[:n], f.OriginalName, group)
	if err != nil {
		return fmt.Errorf("VALIDATION_ERROR: %w", err)
	}
	return nil
}

func RegisterHooks(app core.App) {
	bindImageField := func(collection, field string, multi bool) {
		preHandler := func(e *core.RecordEvent) error {
			if err := compressUploadedImages(e.Record, field); err != nil {
				return err
			}
			return e.Next()
		}
		postHandler := func(e *core.RecordEvent) error {
			ensureWebPThumbs(e.App, e.Record, field, multi)
			return e.Next()
		}
		app.OnRecordCreate(collection).BindFunc(preHandler)
		app.OnRecordUpdate(collection).BindFunc(preHandler)
		app.OnRecordAfterCreateSuccess(collection).BindFunc(postHandler)
		app.OnRecordAfterUpdateSuccess(collection).BindFunc(postHandler)
	}
	bindImageField("products", "images", true)
	bindImageField("cases", "image", false)
	bindImageField("news", "image", false)

	docHandler := func(e *core.RecordEvent) error {
		if err := validateUploadedFiles(e.Record, "file", GroupAny); err != nil {
			return err
		}
		return e.Next()
	}
	app.OnRecordCreate("media_files").BindFunc(docHandler)
	app.OnRecordUpdate("media_files").BindFunc(docHandler)
}

// ErrOrphanCleanupBusy is returned when another orphan scan/cleanup is already running.
var ErrOrphanCleanupBusy = errors.New("ORPHAN_CLEANUP_BUSY")

const maxReportedOrphans = 200

// OrphanItem describes one unreferenced storage object under a PocketBase collection prefix.
type OrphanItem struct {
	Collection string `json:"collection"`
	Key        string `json:"key"`
	Size       int64  `json:"size"`
	ModTime    string `json:"mod_time"`
}

// OrphanCleanupReport summarizes a dry-run scan or real orphan cleanup execution.
type OrphanCleanupReport struct {
	Scanned     int          `json:"scanned"`
	OrphanCount int          `json:"orphan_count"`
	Deleted     int          `json:"deleted"`
	DryRun      bool         `json:"dry_run"`
	MinAgeHours int          `json:"min_age_hours"`
	Orphans     []OrphanItem `json:"orphans"`
	Truncated   bool         `json:"truncated"`
}

// CleanupOrphanFiles removes unreferenced objects strictly inside PocketBase's
// collection-ID prefixes after a 24-hour grace period. Legacy OSS prefixes and
// files referenced by soft-deleted records are never touched.
func CleanupOrphanFiles(app core.App) {
	_, _ = RunOrphanCleanup(app, 24*time.Hour, false)
}

var orphanCleanupRunning atomic.Bool

func cleanupOrphanFiles(app core.App, minAge time.Duration) (scanned int, deleted int) {
	rep, err := RunOrphanCleanup(app, minAge, false)
	if err != nil || rep == nil {
		return 0, 0
	}
	return rep.Scanned, rep.Deleted
}

// RunOrphanCleanup scans PocketBase collection-ID storage prefixes for unreferenced
// objects older than minAge. When dryRun is true, objects are only reported and never deleted.
func RunOrphanCleanup(app core.App, minAge time.Duration, dryRun bool) (*OrphanCleanupReport, error) {
	if !orphanCleanupRunning.CompareAndSwap(false, true) {
		return nil, ErrOrphanCleanupBusy
	}
	defer orphanCleanupRunning.Store(false)

	rep := &OrphanCleanupReport{
		DryRun:      dryRun,
		MinAgeHours: int(minAge / time.Hour),
		Orphans:     []OrphanItem{},
	}

	targets := []struct {
		name  string
		field string
		multi bool
	}{
		{"products", "images", true},
		{"cases", "image", false},
		{"news", "image", false},
		{"media_files", "file", false},
	}

	fsys, err := app.NewFilesystem()
	if err != nil {
		app.Logger().Error("oss_orphan_cleanup filesystem init failed", "error", err)
		return nil, err
	}
	defer fsys.Close()

	for _, t := range targets {
		col, err := app.FindCollectionByNameOrId(t.name)
		if err != nil || col == nil {
			continue
		}
		// Include soft-deleted rows so restorable records never lose their files.
		recs, err := app.FindRecordsByFilter(t.name, "1 = 1", "", 0, 0)
		if err != nil {
			app.Logger().Warn("oss_orphan_cleanup query failed", "collection", t.name, "error", err)
			continue
		}
		active := make(map[string]map[string]bool, len(recs))
		for _, rec := range recs {
			names := fieldFilenames(rec, t.field, t.multi)
			if len(names) == 0 {
				continue
			}
			m := make(map[string]bool, len(names))
			for _, n := range names {
				if n != "" {
					m[n] = true
				}
			}
			active[rec.Id] = m
		}

		prefix := col.Id + "/"
		objs, err := fsys.List(prefix)
		if err != nil {
			app.Logger().Warn("oss_orphan_cleanup list failed", "prefix", prefix, "error", err)
			continue
		}
		if len(recs) == 0 && len(objs) > 0 {
			app.Logger().Warn("oss_orphan_cleanup skipped: empty collection with existing storage objects", "collection", t.name, "objects", len(objs))
			continue
		}
		for _, obj := range objs {
			if obj.IsDir {
				continue
			}
			rep.Scanned++
			if obj.ModTime.IsZero() {
				continue
			}
			if minAge > 0 && time.Since(obj.ModTime) < minAge {
				continue
			}
			rel, hasPrefix := strings.CutPrefix(obj.Key, prefix)
			if !hasPrefix {
				continue
			}
			recID, rest, ok := strings.Cut(rel, "/")
			if !ok || recID == "" || rest == "" {
				continue
			}
			filesMap := active[recID]
			if filesMap != nil {
				if filesMap[rest] {
					continue
				}
				if strings.HasPrefix(rest, "thumbs_") {
					dirPart, _, _ := strings.Cut(rest, "/")
					owner := strings.TrimPrefix(dirPart, "thumbs_")
					if filesMap[owner] {
						continue
					}
				}
			}
			rep.OrphanCount++
			if len(rep.Orphans) < maxReportedOrphans {
				rep.Orphans = append(rep.Orphans, OrphanItem{
					Collection: t.name,
					Key:        obj.Key,
					Size:       obj.Size,
					ModTime:    obj.ModTime.UTC().Format(time.RFC3339),
				})
			} else {
				rep.Truncated = true
			}
			if dryRun {
				continue
			}
			if delErr := fsys.Delete(obj.Key); delErr != nil {
				app.Logger().Warn("oss_orphan_cleanup delete failed", "key", obj.Key, "error", delErr)
				continue
			}
			rep.Deleted++
		}
	}

	app.Logger().Info("oss_orphan_cleanup completed", "dry_run", dryRun, "scanned", rep.Scanned, "orphans", rep.OrphanCount, "deleted", rep.Deleted)
	return rep, nil
}
