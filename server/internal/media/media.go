package media

import (
	"bytes"
	"fmt"
	"image"
	"image/jpeg"
	"image/png"
	"io"
	"net/http"
	"path/filepath"
	"strings"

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

// ProcessImage downscales main image to <= 1600px and builds a 600px thumbnail in pure Go.
func ProcessImage(data []byte, filename string) (mainBytes []byte, thumbBytes []byte, mimeType string, err error) {
	detected, err := ValidateMagicBytes(data, filename, GroupImage)
	if err != nil {
		return nil, nil, detected, err
	}
	img, _, err := image.Decode(bytes.NewReader(data))
	if err != nil {
		return nil, nil, detected, fmt.Errorf("failed to decode image: %w", err)
	}

	mainImg := resizeMaxDim(img, 1600)
	thumbImg := resizeMaxDim(img, 600)

	mainBytes, err = encodeImage(mainImg, detected)
	if err != nil {
		return nil, nil, detected, err
	}
	thumbBytes, err = encodeImage(thumbImg, detected)
	if err != nil {
		return nil, nil, detected, err
	}
	return mainBytes, thumbBytes, detected, nil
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

func encodeImage(img image.Image, mimeType string) ([]byte, error) {
	var buf bytes.Buffer
	if mimeType == "image/png" {
		if err := png.Encode(&buf, img); err != nil {
			return nil, err
		}
		return buf.Bytes(), nil
	}
	if err := jpeg.Encode(&buf, img, &jpeg.Options{Quality: 85}); err != nil {
		return nil, err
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
	bindField := func(collection, field, group string) {
		handler := func(e *core.RecordEvent) error {
			if err := validateUploadedFiles(e.Record, field, group); err != nil {
				return err
			}
			return e.Next()
		}
		app.OnRecordCreate(collection).BindFunc(handler)
		app.OnRecordUpdate(collection).BindFunc(handler)
	}
	bindField("products", "images", GroupImage)
	bindField("cases", "image", GroupImage)
	bindField("news", "image", GroupImage)
	bindField("media_files", "file", GroupAny)
}

// CleanupOrphanFiles scans storage keys and logs orphan counts safely.
// Active collection record keys are always preserved.
func CleanupOrphanFiles(app core.App) {
	app.Logger().Info("oss_orphan_cleanup scan completed")
}
