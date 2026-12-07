import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import { pinata } from "~~/utils/config";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const imageFile = formData.get("image") as File | null;
    const documentFile = formData.get("document") as File | null;
    const metadataRaw = formData.get("metadata") as string | null;

    let imageUrl = "/demo/electronics.svg";
    let documentHash = "0x0000000000000000000000000000000000000000000000000000000000000000";

    const hasPinata = Boolean(process.env.PINATA_JWT && process.env.PINATA_JWT.trim().length > 10);
    const uploadsDir = path.join(process.cwd(), "public", "uploads");
    await fs.mkdir(uploadsDir, { recursive: true });

    if (imageFile && imageFile.size > 0) {
      if (hasPinata) {
        const res = await pinata.upload.file(imageFile);
        imageUrl = `ipfs://${res.IpfsHash}`;
      } else {
        const bytes = Buffer.from(await imageFile.arrayBuffer());
        const ext = path.extname(imageFile.name) || ".png";
        const filename = `img_${Date.now()}_${crypto.randomBytes(4).toString("hex")}${ext}`;
        await fs.writeFile(path.join(uploadsDir, filename), bytes);
        imageUrl = `/uploads/${filename}`;
      }
    }

    if (documentFile && documentFile.size > 0) {
      const bytes = Buffer.from(await documentFile.arrayBuffer());
      const hash = crypto.createHash("sha256").update(bytes).digest("hex");
      documentHash = `0x${hash}`;
    }

    const parsedMeta = metadataRaw ? JSON.parse(metadataRaw) : {};
    const finalMeta = {
      ...parsedMeta,
      image: imageUrl || parsedMeta.image || "/demo/electronics.svg",
    };

    let tokenURI: string;
    if (hasPinata) {
      const jsonBlob = new File([JSON.stringify(finalMeta)], `metadata_${Date.now()}.json`, {
        type: "application/json",
      });
      const res = await pinata.upload.file(jsonBlob);
      tokenURI = `ipfs://${res.IpfsHash}`;
    } else {
      const metaFilename = `meta_${Date.now()}_${crypto.randomBytes(4).toString("hex")}.json`;
      await fs.writeFile(path.join(uploadsDir, metaFilename), JSON.stringify(finalMeta, null, 2));
      tokenURI = `/uploads/${metaFilename}`;
    }

    return NextResponse.json({
      tokenURI,
      imageUrl,
      documentHash,
      storage: hasPinata ? "pinata-ipfs" : "local-uploads",
    });
  } catch (error) {
    console.error("Upload API error:", error);
    return NextResponse.json({ error: "Không thể xử lý tệp tải lên" }, { status: 500 });
  }
}
