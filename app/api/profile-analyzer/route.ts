const MODEL = "gemini-3.5-flash-lite";
const MAX_BODY_BYTES = 1_500_000;
const MAX_IMAGE_BASE64_LENGTH = 1_200_000;

type ProfileInput = {
  displayName: string;
  username: string;
  niche: string;
  bio: string;
  website: string;
  imageDataUrl: string;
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

function validateInput(value: unknown): ProfileInput | null {
  if (!isRecord(value)) return null;

  const fields = ["displayName", "username", "niche", "bio", "website"] as const;
  if (fields.some((field) => typeof value[field] !== "string")) return null;

  const { displayName, username, niche, bio, website } = value as Record<
    (typeof fields)[number],
    string
  >;
  if (
    displayName.length > 64 ||
    username.length > 30 ||
    !/^[A-Za-z0-9._]*$/.test(username) ||
    niche.trim().length < 2 ||
    niche.length > 120 ||
    !bio.trim() ||
    bio.length > 150 ||
    website.length > 200
  ) {
    return null;
  }

  const imageDataUrl = value.imageDataUrl === undefined ? "" : value.imageDataUrl;
  if (typeof imageDataUrl !== "string") return null;
  if (imageDataUrl) {
    const match = imageDataUrl.match(
      /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/,
    );
    if (!match || match[2].length > MAX_IMAGE_BASE64_LENGTH) return null;
  }

  return {
    displayName: displayName.trim(),
    username,
    niche: niche.trim(),
    bio: bio.trim(),
    website: website.trim(),
    imageDataUrl,
  };
}

function createPrompt(input: ProfileInput) {
  return [
    "Evaluasi dan bantu optimalkan profil Instagram berdasarkan detail yang diberikan pemilik akun.",
    "Berikan jawaban dalam bahasa Indonesia yang spesifik, jujur, suportif, dan dapat langsung diterapkan.",
    "profileScore adalah skor kualitas profil saat ini dari 0 sampai 100, bukan prediksi jumlah followers atau engagement.",
    "bioAnalysis harus mengevaluasi kejelasan, audiens, nilai/manfaat, kata kunci, ajakan bertindak, dan pemakaian batas karakter bio. Jangan membuat klaim yang tidak didukung input.",
    input.imageDataUrl
      ? "profilePhotoAnalysis harus menilai foto yang dilampirkan berdasarkan keterlihatan subjek, komposisi, keterbacaan dalam ukuran kecil, dan kesesuaian dengan niche. Hindari asumsi identitas atau atribut pribadi."
      : "Tidak ada foto profil yang dilampirkan. Nyatakan bahwa foto belum dapat dievaluasi dan berikan satu panduan singkat untuk foto profil yang sesuai dengan niche.",
    "usernameSuggestions harus berisi 3 sampai 5 ide username ringkas dan mudah diingat berdasarkan nama, username, dan niche yang diberikan. Gunakan hanya huruf, angka, titik, dan garis bawah, tanpa tanda @. Jangan mengklaim ketersediaan username.",
    "optimizations harus berisi 3 sampai 5 langkah prioritas yang mencakup nama profil, bio, foto profil, tautan atau elemen profil lain yang relevan. Hindari mengulang isi analisis.",
    `Nama profil: ${input.displayName || "tidak diisi"}`,
    `Username saat ini: ${input.username || "tidak diisi"}`,
    `Bidang/niche: ${input.niche}`,
    `Bio (${input.bio.length}/150 karakter): ${input.bio}`,
    `Website/tautan bio: ${input.website || "tidak diisi"}`,
  ].join("\n");
}

function getErrorMessage(status: number) {
  if (status === 429) return "Batas permintaan AI tercapai. Tunggu sebentar lalu coba lagi.";
  if (status === 400) return "Gemini menolak format permintaan. Periksa input dan konfigurasi model.";
  if (status === 401 || status === 403) return "Akses Gemini ditolak. Periksa GEMINI_API_KEY dan izin Gemini API.";
  if (status === 404) return "Model Gemini tidak tersedia untuk kunci API ini.";
  if (status >= 500) return "Layanan Gemini sedang bermasalah. Coba lagi beberapa saat.";
  return `Gemini gagal memproses permintaan (HTTP ${status}).`;
}

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) {
    return Response.json({ error: "Permintaan lintas origin tidak diizinkan." }, { status: 403 });
  }
  if (Number(request.headers.get("content-length") || 0) > MAX_BODY_BYTES) {
    return Response.json({ error: "Ukuran permintaan terlalu besar." }, { status: 413 });
  }

  let body: unknown;
  try {
    body = await readJsonBody(request);
  } catch (cause) {
    const tooLarge = cause instanceof Error && cause.message === "body-too-large";
    return Response.json(
      { error: tooLarge ? "Ukuran permintaan terlalu besar." : "Data profil tidak valid." },
      { status: tooLarge ? 413 : 400 },
    );
  }

  const input = validateInput(body);
  if (!input) {
    return Response.json({ error: "Periksa kembali detail profil yang dimasukkan." }, { status: 400 });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return Response.json(
      { error: "Gemini belum dikonfigurasi. Isi GEMINI_API_KEY di environment server." },
      { status: 503 },
    );
  }

  const parts: Array<Record<string, unknown>> = [{ text: createPrompt(input) }];
  if (input.imageDataUrl) {
    const match = input.imageDataUrl.match(
      /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/,
    );
    if (!match) {
      return Response.json({ error: "Format foto profil tidak valid." }, { status: 400 });
    }
    parts.push({ inlineData: { mimeType: match[1], data: match[2] } });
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
            parts: [{ text: "Kamu adalah konsultan optimasi profil Instagram yang memberi saran aman, jujur, dan praktis." }],
          },
          contents: [{ role: "user", parts }],
          generationConfig: {
            responseMimeType: "application/json",
            responseSchema: {
              type: "OBJECT",
              properties: {
                profileScore: { type: "INTEGER" },
                bioAnalysis: { type: "STRING" },
                profilePhotoAnalysis: { type: "STRING" },
                usernameSuggestions: { type: "ARRAY", items: { type: "STRING" } },
                optimizations: { type: "ARRAY", items: { type: "STRING" } },
              },
              required: [
                "profileScore",
                "bioAnalysis",
                "profilePhotoAnalysis",
                "usernameSuggestions",
                "optimizations",
              ],
            },
            temperature: 0.65,
          },
        }),
        cache: "no-store",
        signal: AbortSignal.timeout(60_000),
      },
    );
  } catch (cause) {
    const timedOut = cause instanceof Error && cause.name === "TimeoutError";
    return Response.json(
      { error: timedOut ? "Permintaan ke Gemini melewati batas waktu 60 detik." : "Koneksi ke Gemini gagal. Coba lagi." },
      { status: timedOut ? 504 : 502 },
    );
  }

  if (!response.ok) {
    return Response.json(
      { error: getErrorMessage(response.status) },
      { status: response.status === 429 ? 429 : 502 },
    );
  }

  let result: unknown;
  try {
    result = await response.json();
  } catch {
    return Response.json({ error: "Respons AI tidak dapat dibaca." }, { status: 502 });
  }

  const record = isRecord(result) ? result : null;
  const candidates = record?.candidates;
  const candidate = Array.isArray(candidates) && isRecord(candidates[0]) ? candidates[0] : null;
  const content = candidate && isRecord(candidate.content) ? candidate.content : null;
  const responseParts = content && Array.isArray(content.parts) ? content.parts : [];
  const textPart = responseParts.find((part) => isRecord(part) && typeof part.text === "string");

  if (!isRecord(textPart) || typeof textPart.text !== "string") {
    return Response.json({ error: "AI tidak menghasilkan evaluasi. Coba lagi." }, { status: 502 });
  }

  let analysis: unknown;
  try {
    analysis = JSON.parse(textPart.text);
  } catch {
    return Response.json({ error: "Format hasil AI tidak valid. Coba lagi." }, { status: 502 });
  }

  if (
    !isRecord(analysis) ||
    typeof analysis.profileScore !== "number" ||
    !Number.isFinite(analysis.profileScore) ||
    typeof analysis.bioAnalysis !== "string" ||
    typeof analysis.profilePhotoAnalysis !== "string" ||
    !Array.isArray(analysis.usernameSuggestions) ||
    !Array.isArray(analysis.optimizations)
  ) {
    return Response.json({ error: "Hasil evaluasi AI tidak lengkap. Coba lagi." }, { status: 502 });
  }

  return Response.json({
    score: Math.max(0, Math.min(100, Math.round(analysis.profileScore))),
    bioAnalysis: analysis.bioAnalysis.slice(0, 1500),
    profilePhotoAnalysis: analysis.profilePhotoAnalysis.slice(0, 1000),
    usernameSuggestions: analysis.usernameSuggestions
      .filter((item): item is string => typeof item === "string")
      .map((item) => item.replace(/^@/, "").replace(/[^A-Za-z0-9._]/g, "").slice(0, 30))
      .filter(Boolean)
      .slice(0, 5),
    optimizations: analysis.optimizations
      .filter((item): item is string => typeof item === "string")
      .map((item) => item.slice(0, 500))
      .slice(0, 5),
  });
}
