package media

import (
	"bytes"
	"fmt"
	"image"
	"image/color"
	"image/jpeg"
	"image/png"
	"io"
	"strings"
	"testing"
	"time"

	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tests"
	"github.com/pocketbase/pocketbase/tools/filesystem"
	xwebp "golang.org/x/image/webp"
	_ "klearvoy-server/migrations"
)

func makeTestRGBA(w, h int, alpha uint8) *image.RGBA {
	img := image.NewRGBA(image.Rect(0, 0, w, h))
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			img.SetRGBA(x, y, color.RGBA{
				R: uint8((x * 255) / max(1, w)),
				G: uint8((y * 255) / max(1, h)),
				B: 160,
				A: alpha,
			})
		}
	}
	return img
}

func encodeJPEGBytes(t *testing.T, img image.Image) []byte {
	t.Helper()
	var buf bytes.Buffer
	if err := jpeg.Encode(&buf, img, &jpeg.Options{Quality: 90}); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}

func encodePNGBytes(t *testing.T, img image.Image) []byte {
	t.Helper()
	var buf bytes.Buffer
	if err := png.Encode(&buf, img); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}

func TestValidateMagicBytes(t *testing.T) {
	jpeg := []byte{0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 'J', 'F', 'I', 'F', 0x00, 0x01}
	if mime, err := ValidateMagicBytes(jpeg, "photo.jpg", GroupImage); err != nil || mime != "image/jpeg" {
		t.Fatalf("expected valid jpeg, got mime=%s err=%v", mime, err)
	}

	pngHeader := []byte{0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D}
	if mime, err := ValidateMagicBytes(pngHeader, "icon.png", GroupImage); err != nil || mime != "image/png" {
		t.Fatalf("expected valid png, got mime=%s err=%v", mime, err)
	}

	webpHeader := []byte("RIFF\x24\x00\x00\x00WEBPVP8 ")
	if mime, err := ValidateMagicBytes(webpHeader, "pic.webp", GroupImage); err != nil || mime != "image/webp" {
		t.Fatalf("expected valid webp, got mime=%s err=%v", mime, err)
	}

	pdf := []byte("%PDF-1.7\n1 0 obj\n<<>>\nendobj")
	if mime, err := ValidateMagicBytes(pdf, "catalog.pdf", GroupDocument); err != nil || mime != "application/pdf" {
		t.Fatalf("expected valid pdf, got mime=%s err=%v", mime, err)
	}

	zipBytes := []byte{0x50, 0x4B, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00}
	if _, err := ValidateMagicBytes(zipBytes, "spec.docx", GroupDocument); err != nil {
		t.Fatalf("expected valid docx (zip magic), got err=%v", err)
	}

	// Spoofed executable/HTML disguised as .jpg or .pdf must be rejected
	spoofHTML := []byte("<html><script>alert(1)</script></html>")
	if _, err := ValidateMagicBytes(spoofHTML, "evil.jpg", GroupImage); err == nil {
		t.Fatalf("expected spoofed HTML .jpg to be rejected")
	}
	if _, err := ValidateMagicBytes(spoofHTML, "evil.pdf", GroupDocument); err == nil {
		t.Fatalf("expected spoofed HTML .pdf to be rejected")
	}

	// Valid PDF bytes disguised as .jpg must be rejected
	if _, err := ValidateMagicBytes(pdf, "not-an-image.jpg", GroupImage); err == nil {
		t.Fatalf("expected PDF disguised as .jpg to be rejected")
	}
}

func TestProcessImageWebPAndResize(t *testing.T) {
	cases := []struct {
		name string
		data []byte
	}{
		{"wide.jpg", encodeJPEGBytes(t, makeTestRGBA(2400, 1200, 255))},
		{"alpha.png", encodePNGBytes(t, makeTestRGBA(2000, 1000, 180))},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			mainBytes, thumbBytes, mime, err := ProcessImage(tc.data, tc.name)
			if err != nil {
				t.Fatalf("ProcessImage failed: %v", err)
			}
			if mime != "image/webp" {
				t.Fatalf("expected image/webp mime, got %q", mime)
			}
			if detectMagicMIME(mainBytes) != "image/webp" || detectMagicMIME(thumbBytes) != "image/webp" {
				t.Fatalf("expected RIFF/WEBP magic on main and thumb")
			}

			mainImg, err := xwebp.Decode(bytes.NewReader(mainBytes))
			if err != nil {
				t.Fatalf("x/image/webp failed to decode main: %v", err)
			}
			if mainImg.Bounds().Dx() != 1600 || mainImg.Bounds().Dy() != 800 {
				t.Fatalf("expected main 1600x800, got %v", mainImg.Bounds())
			}

			thumbImg, err := xwebp.Decode(bytes.NewReader(thumbBytes))
			if err != nil {
				t.Fatalf("x/image/webp failed to decode thumb: %v", err)
			}
			if thumbImg.Bounds().Dx() != 600 || thumbImg.Bounds().Dy() != 300 {
				t.Fatalf("expected thumb 600x300, got %v", thumbImg.Bounds())
			}
		})
	}
}

func TestUploadHookCompressesToWebPAndGeneratesThumb(t *testing.T) {
	app, err := tests.NewTestApp()
	if err != nil {
		t.Fatal(err)
	}
	defer app.Cleanup()
	RegisterHooks(app)

	col, err := app.FindCollectionByNameOrId("products")
	if err != nil {
		t.Fatal(err)
	}
	jpegBytes := encodeJPEGBytes(t, makeTestRGBA(2000, 1000, 255))
	upload, err := filesystem.NewFileFromBytes(jpegBytes, "handle.jpg")
	if err != nil {
		t.Fatal(err)
	}

	rec := core.NewRecord(col)
	rec.Set("company_code", "KV-WEBP-1")
	rec.Set("status", "ACTIVE")
	rec.Set("i18n", map[string]any{"en": map[string]any{"name": "Handle", "review_status": "REVIEWED"}})
	rec.Set("images", []*filesystem.File{upload})
	if err := app.Save(rec); err != nil {
		t.Fatalf("save product with image failed: %v", err)
	}

	savedNames := rec.GetStringSlice("images")
	if len(savedNames) != 1 || !strings.HasSuffix(savedNames[0], ".webp") {
		t.Fatalf("expected saved filename ending in .webp, got %v", savedNames)
	}

	fsys, err := app.NewFilesystem()
	if err != nil {
		t.Fatal(err)
	}
	defer fsys.Close()

	mainKey := rec.BaseFilesPath() + "/" + savedNames[0]
	mr, err := fsys.GetReader(mainKey)
	if err != nil {
		t.Fatalf("read main file failed: %v", err)
	}
	mainRaw, _ := io.ReadAll(mr)
	_ = mr.Close()
	mainImg, err := xwebp.Decode(bytes.NewReader(mainRaw))
	if err != nil {
		t.Fatalf("main file is not valid WebP: %v", err)
	}
	if mainImg.Bounds().Dx() > 1600 || mainImg.Bounds().Dy() > 1600 {
		t.Fatalf("expected main <=1600px, got %v", mainImg.Bounds())
	}

	thumbKey := fmt.Sprintf("%s/thumbs_%s/600x600f_%s", rec.BaseFilesPath(), savedNames[0], savedNames[0])
	tr, err := fsys.GetReader(thumbKey)
	if err != nil {
		t.Fatalf("expected pre-generated 600px WebP thumb at %s: %v", thumbKey, err)
	}
	thumbRaw, _ := io.ReadAll(tr)
	_ = tr.Close()
	thumbImg, err := xwebp.Decode(bytes.NewReader(thumbRaw))
	if err != nil {
		t.Fatalf("thumb file is not valid WebP: %v", err)
	}
	if thumbImg.Bounds().Dx() != 600 || thumbImg.Bounds().Dy() != 300 {
		t.Fatalf("expected thumb 600x300, got %v", thumbImg.Bounds())
	}
}

func TestCleanupOrphanFilesSafety(t *testing.T) {
	app, err := tests.NewTestApp()
	if err != nil {
		t.Fatal(err)
	}
	defer app.Cleanup()
	RegisterHooks(app)

	col, err := app.FindCollectionByNameOrId("products")
	if err != nil {
		t.Fatal(err)
	}
	imgBytes := encodeJPEGBytes(t, makeTestRGBA(800, 400, 255))

	// Active product
	up1, _ := filesystem.NewFileFromBytes(imgBytes, "active.jpg")
	pActive := core.NewRecord(col)
	pActive.Set("company_code", "KV-CLN-1")
	pActive.Set("status", "ACTIVE")
	pActive.Set("i18n", map[string]any{"en": map[string]any{"name": "Active", "review_status": "REVIEWED"}})
	pActive.Set("images", []*filesystem.File{up1})
	if err := app.Save(pActive); err != nil {
		t.Fatal(err)
	}
	activeName := pActive.GetStringSlice("images")[0]

	// Soft-deleted product (files MUST be preserved)
	up2, _ := filesystem.NewFileFromBytes(imgBytes, "softdel.jpg")
	pSoft := core.NewRecord(col)
	pSoft.Set("company_code", "KV-CLN-2")
	pSoft.Set("status", "ACTIVE")
	pSoft.Set("deleted_at", time.Now().UTC().Format("2006-01-02 15:04:05.000Z"))
	pSoft.Set("i18n", map[string]any{"en": map[string]any{"name": "SoftDel", "review_status": "REVIEWED"}})
	pSoft.Set("images", []*filesystem.File{up2})
	if err := app.Save(pSoft); err != nil {
		t.Fatal(err)
	}
	softName := pSoft.GetStringSlice("images")[0]

	fsys, err := app.NewFilesystem()
	if err != nil {
		t.Fatal(err)
	}
	defer fsys.Close()

	legacyKey := "legacy-uploads/keep.jpg"
	orphanKey := col.Id + "/gone12345678901/orphan.webp"
	if err := fsys.Upload([]byte("legacy"), legacyKey); err != nil {
		t.Fatal(err)
	}
	if err := fsys.Upload([]byte("orphan"), orphanKey); err != nil {
		t.Fatal(err)
	}

	// With 24h grace period, fresh orphan must be KEPT
	cleanupOrphanFiles(app, 24*time.Hour)
	if ok, _ := fsys.Exists(orphanKey); !ok {
		t.Fatalf("fresh orphan should be preserved by 24h grace period")
	}

	// Dry-run scan with minAge=0 reports orphan WITHOUT deleting it
	dryRep, dryErr := RunOrphanCleanup(app, 0, true)
	if dryErr != nil {
		t.Fatalf("dry-run failed: %v", dryErr)
	}
	if !dryRep.DryRun || dryRep.OrphanCount != 1 || dryRep.Deleted != 0 || len(dryRep.Orphans) != 1 || dryRep.Orphans[0].Key != orphanKey {
		t.Fatalf("unexpected dry-run report: %+v", dryRep)
	}
	if ok, _ := fsys.Exists(orphanKey); !ok {
		t.Fatalf("dry-run must NOT delete orphan key %q", orphanKey)
	}

	// With minAge=0, orphan is DELETED while active, thumb, soft-deleted, and legacy keys remain
	_, deleted := cleanupOrphanFiles(app, 0)
	if deleted != 1 {
		t.Fatalf("expected exactly 1 orphan deleted, got %d", deleted)
	}
	if ok, _ := fsys.Exists(orphanKey); ok {
		t.Fatalf("expected orphan key to be deleted")
	}
	mustExist := []string{
		pActive.BaseFilesPath() + "/" + activeName,
		fmt.Sprintf("%s/thumbs_%s/600x600f_%s", pActive.BaseFilesPath(), activeName, activeName),
		pSoft.BaseFilesPath() + "/" + softName,
		legacyKey,
	}
	for _, k := range mustExist {
		if ok, _ := fsys.Exists(k); !ok {
			t.Fatalf("expected protected key %q to remain", k)
		}
	}
}
