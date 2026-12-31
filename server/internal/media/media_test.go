package media

import "testing"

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
