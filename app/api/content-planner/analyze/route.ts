const MODEL = "gemini-3.5-flash-lite";
const MAX_BODY_BYTES = 5 * 1024 * 1024;
const MAX_IMAGES = 8;
const MAX_IMAGE_BASE64_LENGTH = 500_000;

type AnalysisPost = {
  title: string;
  format: "Foto" | "Carousel" | "Reels";
  imageDataUrl: string;
};

type AnalysisRequest = {
  style: "organized" | "natural";
  posts: AnalysisPost[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function readJsonBody(request: Request): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) throw new Error("empty-body");

  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > MAX_BODY_BYTES) {
        await reader.cancel();
        throw new Error("body-too-large");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const body = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return JSON.parse(new TextDecoder().decode(body));
}

function validateRequest(value: unknown): AnalysisRequest | null {
  if (!isRecord(value) || !Array.isArray(value.posts)) return null;
  if (value.style !== "organized" && value.style !== "natural") return null;
  if (value.posts.length < 1 || value.posts.length > MAX_IMAGES) return null;

  let totalImageLength = 0;
  const posts: AnalysisPost[] = [];
  for (const post of value.posts) {
    if (!isRecord(post)) return null;
    if (
      typeof post.title !== "string" ||
      post.title.length > 200 ||
      !["Foto", "Carousel", "Reels"].includes(String(post.format)) ||
      typeof post.imageDataUrl !== "string"
    ) {
      return null;
    }

    const match = post.imageDataUrl.match(/^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/);
    if (!match || match[1].length > MAX_IMAGE_BASE64_LENGTH) return null;
    totalImageLength += match[1].length;
    if (totalImageLength > MAX_BODY_BYTES) return null;

    posts.push({
      title: post.title.trim(),
      format: post.format as AnalysisPost["format"],
      imageDataUrl: post.imageDataUrl,
    });
  }
  return { style: value.style, posts };
}

function getErrorMessage(status: number) {
  if (status === 429) return "Batas permintaan Gemini tercapai. Tunggu sebentar lalu coba lagi.";
  if (status === 400) {
    return "Google Gemini menolak format permintaan (HTTP 400). Periksa payload dan konfigurasi model.";
  }
  if (status === 401 || status === 403) {
    return `Google Gemini menolak API key atau izinnya (HTTP ${status}). Pastikan key aktif dan berasal dari Google AI Studio.`;
  }
  if (status === 404) {
    return "Google Gemini tidak menemukan model atau resource yang diminta (HTTP 404).";
  }
  if (status >= 500) {
    return `Google Gemini mengalami gangguan layanan (HTTP ${status}). Coba lagi nanti.`;
  }
  return `Google Gemini menolak permintaan (HTTP ${status}).`;
}

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) {
    return Response.json({ error: "Permintaan lintas origin tidak diizinkan." }, { status: 403 });
  }

  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > MAX_BODY_BYTES) {
    return Response.json({ error: "Ukuran permintaan terlalu besar." }, { status: 413 });
  }

  let body: unknown;
  try {
    body = await readJsonBody(request);
  } catch (error) {
    const tooLarge = error instanceof Error && error.message === "body-too-large";
    return Response.json(
      { error: tooLarge ? "Ukuran permintaan terlalu besar." : "Data analisis tidak valid." },
      { status: tooLarge ? 413 : 400 },
    );
  }

  const input = validateRequest(body);
  if (!input) {
    return Response.json({ error: "Data analisis tidak valid atau melebihi batas." }, { status: 400 });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return Response.json(
      { error: "Gemini belum dikonfigurasi. Isi GEMINI_API_KEY di environment server." },
      { status: 503 },
    );
  }

  const prompt = [
    `Evaluasi ${input.posts.length} materi Instagram untuk gaya feed ${input.style}.`,
    "Nilai kualitas visual keseluruhan secara konstruktif berdasarkan foto yang diberikan, keselarasan palet, variasi, komposisi, keterbacaan subjek, dan kesesuaian antar materi.",
    "Bedakan hasil menjadi dua bagian: summary sebagai Penilaian singkat, dan recommendations sebagai Saran berupa 2 sampai 5 langkah perbaikan yang spesifik dan dapat dilakukan.",
    "Usulkan 3 ide caption singkat dalam bahasa Indonesia yang memakai pola/gaya konten Instagram yang sedang viral, seperti hook pembuka, storytelling singkat, pertanyaan interaktif, atau call to action.",
    "Setiap ide caption harus terasa alami, relevan dengan gambar dan judul, mudah dibaca, serta berpotensi meningkatkan engagement. Jangan mengklaim bahwa caption sudah dipastikan viral.",
    "Jangan mengarang detail yang tidak tampak pada gambar. imageNotes harus satu catatan singkat untuk setiap gambar dengan urutan yang sama.",
    "overallScore harus bilangan bulat 0 sampai 100. Tanggapi dalam bahasa Indonesia.",
    `Informasi materi: ${input.posts.map((post, index) => `${index + 1}. ${post.title || "Tanpa judul"} (${post.format})`).join("; ")}`,
  ].join("\n");

  const parts: Array<Record<string, unknown>> = [{ text: prompt }];
  for (const post of input.posts) {
    const base64 = post.imageDataUrl.slice("data:image/jpeg;base64,".length);
    parts.push({ inlineData: { mimeType: "image/jpeg", data: base64 } });
  }

  let response: Response;
  try {
    response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: "Kamu adalah konsultan strategi visual dan konten Instagram. Berikan evaluasi jujur, spesifik, aman, dan ringkas." }],
          },
          contents: [{ role: "user", parts }],
          generationConfig: {
            responseMimeType: "application/json",
            responseSchema: {
              type: "OBJECT",
              properties: {
                overallScore: { type: "INTEGER" },
                summary: { type: "STRING" },
                recommendations: { type: "ARRAY", items: { type: "STRING" } },
                imageNotes: { type: "ARRAY", items: { type: "STRING" } },
                captionIdeas: { type: "ARRAY", items: { type: "STRING" } },
              },
              required: ["overallScore", "summary", "recommendations", "imageNotes", "captionIdeas"],
            },
          },
        }),
        cache: "no-store",
        signal: AbortSignal.timeout(60_000),
      },
    );
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    return Response.json(
      { error: timedOut ? "Permintaan ke Gemini melewati batas waktu 60 detik." : "Koneksi ke Gemini gagal. Periksa koneksi server lalu coba lagi." },
      { status: timedOut ? 504 : 502 },
    );
  }

  if (!response.ok) {
    return Response.json({ error: getErrorMessage(response.status) }, { status: response.status === 429 ? 429 : 502 });
  }

  let result: unknown;
  try {
    result = await response.json();
  } catch {
    return Response.json({ error: "Gemini mengirim respons yang tidak dapat dibaca." }, { status: 502 });
  }

  const responseRecord = isRecord(result) ? result : null;
  const candidates = responseRecord?.candidates;
  const candidate = Array.isArray(candidates) && isRecord(candidates[0]) ? candidates[0] : null;
  const content = candidate && isRecord(candidate.content) ? candidate.content : null;
  const responseParts = content && Array.isArray(content.parts) ? content.parts : [];
  const textPart = responseParts.find((part) => isRecord(part) && typeof part.text === "string");

  if (!textPart || !isRecord(textPart)) {
    return Response.json({ error: "Gemini tidak menghasilkan evaluasi. Coba lagi dengan foto yang berbeda." }, { status: 502 });
  }

  let analysis: unknown;
  try {
    analysis = JSON.parse(textPart.text as string);
  } catch {
    return Response.json({ error: "Hasil evaluasi Gemini tidak valid. Coba lagi." }, { status: 502 });
  }

  if (
    !isRecord(analysis) ||
    typeof analysis.overallScore !== "number" ||
    !Number.isFinite(analysis.overallScore) ||
    typeof analysis.summary !== "string" ||
    (!Array.isArray(analysis.recommendations) && typeof analysis.recommendation !== "string") ||
    !Array.isArray(analysis.imageNotes) ||
    !Array.isArray(analysis.captionIdeas)
  ) {
    return Response.json({ error: "Hasil evaluasi Gemini tidak lengkap. Coba lagi." }, { status: 502 });
  }

  const recommendations = Array.isArray(analysis.recommendations)
    ? analysis.recommendations.filter((item): item is string => typeof item === "string").slice(0, 5)
    : typeof analysis.recommendation === "string"
      ? analysis.recommendation
          .split(/\n+|(?<=[.!?])\s+/)
          .map((item) => item.replace(/^\s*(?:[-*•]\s*)/, "").trim())
          .filter(Boolean)
          .slice(0, 5)
      : [];

  return Response.json({
    overallScore: Math.max(0, Math.min(100, Math.round(analysis.overallScore))),
    summary: analysis.summary.slice(0, 1000),
    recommendation: typeof analysis.recommendation === "string" ? analysis.recommendation.slice(0, 1500) : recommendations.join("\n"),
    recommendations,
    imageNotes: analysis.imageNotes.filter((note): note is string => typeof note === "string").slice(0, MAX_IMAGES),
    captionIdeas: analysis.captionIdeas.filter((idea): idea is string => typeof idea === "string").slice(0, 3),
  });
}
