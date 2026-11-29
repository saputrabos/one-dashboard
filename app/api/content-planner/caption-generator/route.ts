const MODEL = "gemini-3.5-flash-lite";

type Input = {
  topic: string;
  audience: string;
  trend: string;
  objective: string;
  product: string;
  platform: string;
  tone: string;
  captionLength: string;
  hashtagCount: number;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isShortString(value: unknown): value is string {
  return typeof value === "string" && value.length <= 2000;
}

function validate(value: unknown): Input | null {
  if (!isRecord(value)) return null;

  if (
    !isShortString(value.topic) ||
    !isShortString(value.audience) ||
    !isShortString(value.objective) ||
    !isShortString(value.product) ||
    !isShortString(value.platform) ||
    !isShortString(value.tone) ||
    !isShortString(value.captionLength) ||
    typeof value.hashtagCount !== "number" ||
    !Number.isInteger(value.hashtagCount) ||
    value.hashtagCount < 3 ||
    value.hashtagCount > 30
  ) {
    return null;
  }

  const trend = value.trend === undefined ? "" : value.trend;
  if (typeof trend !== "string" || trend.length > 500) return null;
  if (!value.topic.trim()) return null;

  return {
    topic: value.topic.trim(),
    audience: value.audience.trim(),
    trend: trend.trim(),
    objective: value.objective,
    product: value.product,
    platform: value.platform,
    tone: value.tone,
    captionLength: value.captionLength,
    hashtagCount: value.hashtagCount,
  };
}

function createPrompt(input: Input) {
  return [
    "Buat caption dan hashtag bahasa Indonesia yang relevan, alami, dan sesuai konteks.",
    "Sesuaikan pilihan kata, minat, kebutuhan, dan masalah dengan target audiens; jangan menulis terlalu umum.",
    "Buka caption dengan hook yang jelas dan menarik perhatian, lalu berikan manfaat atau cerita yang membuat orang ingin terus membaca.",
    "Sesuaikan format dengan platform: utamakan retention untuk TikTok/Reels dan percakapan atau shareability untuk Facebook.",
    "Jangan membuat clickbait menyesatkan, klaim/fakta yang tidak diberikan, atau menjanjikan konten pasti FYP/viral.",
    `Topik: ${input.topic}`,
    `Target audiens: ${input.audience || "umum"}`,
    `Tren/audio/format yang diberikan pengguna: ${input.trend || "tidak ada; jangan mengarang tren yang sedang viral"}`,
    `Tujuan: ${input.objective}`,
    `Produk/brand: ${input.product || "tidak disebutkan"}`,
    `Platform: ${input.platform}`,
    `Gaya bahasa: ${input.tone}`,
    `Panjang caption: ${input.captionLength}`,
    `Buat tepat ${input.hashtagCount} hashtag tanpa tanda #, dengan campuran hashtag luas, minat/komunitas audiens, dan niche/topik.`,
    "Pilih hashtag yang relevan dan lazim untuk topik serta audiens. Hindari hashtag yang tidak terkait.",
    "Jangan mengklaim volume pencarian, jumlah pemakaian, atau status trending real-time karena tidak ada data tren langsung.",
    "Buat 3 alternatif hook. Sertakan CTA dan tips singkat.",
  ].join("\n");
}

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) {
    return Response.json({ error: "Permintaan lintas origin tidak diizinkan." }, { status: 403 });
  }
  if (Number(request.headers.get("content-length") || 0) > 24000) {
    return Response.json({ error: "Input terlalu besar." }, { status: 413 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Input tidak valid." }, { status: 400 });
  }

  const input = validate(body);
  if (!input) {
    return Response.json({ error: "Isi topik dan periksa kembali input." }, { status: 400 });
  }

  const key = process.env.GEMINI_API_KEY;
  if (!key) {
    return Response.json(
      { error: "Gemini belum dikonfigurasi. Isi GEMINI_API_KEY pada environment server." },
      { status: 503 },
    );
  }

  let response: Response;
  try {
    response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${encodeURIComponent(key)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: createPrompt(input) }] }],
          generationConfig: {
            responseMimeType: "application/json",
            responseSchema: {
              type: "OBJECT",
              properties: {
                caption: { type: "STRING" },
                hooks: { type: "ARRAY", items: { type: "STRING" } },
                cta: { type: "STRING" },
                hashtags: { type: "ARRAY", items: { type: "STRING" } },
                tips: { type: "STRING" },
              },
              required: ["caption", "hooks", "cta", "hashtags", "tips"],
            },
            temperature: 0.75,
          },
        }),
        cache: "no-store",
        signal: AbortSignal.timeout(60000),
      },
    );
  } catch {
    return Response.json({ error: "Koneksi ke Gemini gagal. Coba lagi." }, { status: 502 });
  }

  if (!response.ok) {
    const status = response.status;
    const error =
      status === 429
        ? "Batas permintaan AI tercapai. Tunggu lalu coba lagi."
        : status === 400
          ? "Gemini menolak format permintaan. Periksa input dan konfigurasi model."
          : status === 401 || status === 403
            ? "Akses Gemini ditolak. Periksa GEMINI_API_KEY dan izin Gemini API."
            : status === 404
              ? "Model Gemini tidak tersedia untuk kunci API ini. Periksa model yang dikonfigurasi."
              : status >= 500
                ? "Layanan Gemini sedang sibuk atau bermasalah. Coba lagi beberapa saat."
                : `Gemini gagal memproses permintaan (HTTP ${status}).`;

    return Response.json({ error }, { status: status === 429 ? 429 : 502 });
  }

  let result: unknown;
  try {
    result = await response.json();
  } catch {
    return Response.json({ error: "Respons AI tidak dapat dibaca." }, { status: 502 });
  }

  const record = isRecord(result) ? result : null;
  const candidates = record?.candidates;
  const candidate =
    Array.isArray(candidates) && isRecord(candidates[0]) ? candidates[0] : null;
  const content = candidate && isRecord(candidate.content) ? candidate.content : null;
  const parts = content && Array.isArray(content.parts) ? content.parts : [];
  const textPart = parts.find((part) => isRecord(part) && typeof part.text === "string");

  if (!isRecord(textPart) || typeof textPart.text !== "string") {
    return Response.json({ error: "AI tidak menghasilkan teks." }, { status: 502 });
  }

  let output: unknown;
  try {
    output = JSON.parse(textPart.text);
  } catch {
    return Response.json({ error: "Format hasil AI tidak valid." }, { status: 502 });
  }

  if (
    !isRecord(output) ||
    typeof output.caption !== "string" ||
    !Array.isArray(output.hooks) ||
    !Array.isArray(output.hashtags) ||
    typeof output.cta !== "string" ||
    typeof output.tips !== "string"
  ) {
    return Response.json({ error: "Hasil AI tidak lengkap." }, { status: 502 });
  }

  return Response.json({
    caption: output.caption.slice(0, 5000),
    hooks: output.hooks.filter((item): item is string => typeof item === "string").slice(0, 3),
    cta: output.cta.slice(0, 1000),
    hashtags: output.hashtags
      .filter((item): item is string => typeof item === "string")
      .slice(0, input.hashtagCount),
    tips: output.tips.slice(0, 1500),
  });
}
