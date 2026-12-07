import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import { pinata } from "~~/utils/config";

export const dynamic = "force-dynamic";

const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

function detectSafeImageExt(buf: Buffer): ".png" | ".jpg" | ".webp" | null {
  if (buf.length < 12) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return ".png";
  }
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return ".jpg";
  }
  // WebP: RIFF....WEBP
  if (buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP") {
    return ".webp";
  }
  return null;
}

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const imageFile = formData.get("image") as File | null;
    const metadataRaw = formData.get("metadata") as string | null;

    let imageUrl = "";
    const hasPinata = Boolean(process.env.PINATA_JWT && process.env.PINATA_JWT.trim().length > 10);
    const uploadsDir = path.join(process.cwd(), "public", "uploads");
    await fs.mkdir(uploadsDir, { recursive: true });

    if (imageFile && imageFile.size > 0) {
      if (imageFile.size > MAX_IMAGE_BYTES) {
        return NextResponse.json({ error: "Kích thước ảnh vượt quá giới hạn 5 MB" }, { status: 400 });
      }

      const bytes = Buffer.from(await imageFile.arrayBuffer());
      const safeExt = detectSafeImageExt(bytes);
      if (!safeExt) {
        return NextResponse.json(
          { error: "Định dạng ảnh không hợp lệ. Chỉ chấp nhận PNG, JPEG hoặc WebP (không nhận SVG/HTML)." },
          { status: 400 },
        );
      }

      if (hasPinata) {
        const res = await pinata.upload.file(imageFile);
        imageUrl = `ipfs://${res.IpfsHash}`;
      } else {
        const filename = `img_${Date.now()}_${crypto.randomBytes(6).toString("hex")}${safeExt}`;
        await fs.writeFile(path.join(uploadsDir, filename), bytes);
        imageUrl = `/uploads/${filename}`;
      }
    }

    const parsedMeta = metadataRaw ? JSON.parse(metadataRaw) : {};
    if (typeof parsedMeta !== "object" || parsedMeta === null) {
      return NextResponse.json({ error: "Metadata không hợp lệ" }, { status: 400 });
    }

    const finalMeta = {
      name: String(parsedMeta.name || "").slice(0, 140),
      description: String(parsedMeta.description || "").slice(0, 2000),
      location: String(parsedMeta.location || "").slice(0, 180),
      attributes: parsedMeta.attributes && typeof parsedMeta.attributes === "object" ? parsedMeta.attributes : {},
      image: imageUrl || String(parsedMeta.image || "/demo/electronics.svg"),
    };

    let tokenURI: string;
    if (hasPinata) {
      const jsonBlob = new File([JSON.stringify(finalMeta)], `metadata_${Date.now()}.json`, {
        type: "application/json",
      });
      const res = await pinata.upload.file(jsonBlob);
      tokenURI = `ipfs://${res.IpfsHash}`;
    } else {
      const metaFilename = `meta_${Date.now()}_${crypto.randomBytes(6).toString("hex")}.json`;
      await fs.writeFile(path.join(uploadsDir, metaFilename), JSON.stringify(finalMeta, null, 2));
      tokenURI = `/uploads/${metaFilename}`;
    }

    return NextResponse.json({
      tokenURI,
      imageUrl: finalMeta.image,
      storage: hasPinata ? "pinata-ipfs" : "local-uploads",
    });
  } catch (error) {
    console.error("Upload API error:", error);
    return NextResponse.json({ error: "Không thể xử lý tệp tải lên" }, { status: 500 });
  }
}
