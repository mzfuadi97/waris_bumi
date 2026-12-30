import { isAdmin } from "../../is-admin";
import { GeminiError, readReceiptImage } from "./gemini";

const MEDIA_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
type MediaType = (typeof MEDIA_TYPES)[number];

function fail(error: string, status: number) {
  return Response.json({ error }, { status });
}

export async function POST(request: Request) {
  if (!(await isAdmin(request))) return fail("Khusus admin.", 403);
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return fail("GEMINI_API_KEY belum diatur di server.", 503);

  const body = (await request.json().catch(() => null)) as {
    image?: unknown;
    mediaType?: unknown;
  } | null;
  const image = body?.image;
  const mediaType = body?.mediaType as MediaType;
  if (typeof image !== "string" || !MEDIA_TYPES.includes(mediaType)) {
    return fail("Gambar tidak valid.", 400);
  }
  if (image.length > 7_000_000) return fail("Gambar terlalu besar.", 413);

  try {
    const receipt = await readReceiptImage(
      apiKey,
      image,
      mediaType,
      process.env.GEMINI_MODEL,
    );

    // Cocokkan penjumlahan item dengan total yang tercetak.
    if (receipt.total !== null && receipt.items.length > 0) {
      const expected =
        receipt.items.reduce((sum, item) => sum + item.harga, 0) -
        Math.abs(receipt.diskon ?? 0) +
        (receipt.pajak_dan_biaya ?? 0);
      if (Math.abs(expected - receipt.total) > 1) {
        receipt.catatan.push(
          `Hitungan item (${Math.round(expected)}) tidak sama dengan total nota (${receipt.total}).`,
        );
      }
    }

    return Response.json(receipt);
  } catch (error) {
    console.error("Gagal membaca struk:", error);
    if (error instanceof GeminiError && error.status === 429) {
      return fail("Kuota gratis Gemini habis, coba lagi nanti.", 429);
    }
    return fail("Layanan pembaca struk sedang bermasalah.", 502);
  }
}
