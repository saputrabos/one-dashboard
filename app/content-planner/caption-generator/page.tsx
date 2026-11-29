"use client";

import { useState } from "react";
import { Copy, LoaderCircle, Sparkles } from "lucide-react";
import DashboardShell from "../../dashboard-shell";
import styles from "./caption-generator.module.css";

type Output = {
  caption: string;
  hooks: string[];
  cta: string;
  hashtags: string[];
  tips: string;
};

export default function CaptionGenerator() {
  const [topic, setTopic] = useState("");
  const [audience, setAudience] = useState("");
  const [trend, setTrend] = useState("");
  const [objective, setObjective] = useState("Meningkatkan engagement");
  const [product, setProduct] = useState("");
  const [platform, setPlatform] = useState("Instagram");
  const [tone, setTone] = useState("Natural dan friendly");
  const [length, setLength] = useState("Sedang");
  const [count, setCount] = useState(15);
  const [result, setResult] = useState<Output | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  async function generate() {
    setError("");
    setResult(null);
    setLoading(true);

    try {
      const response = await fetch("/api/content-planner/caption-generator", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          topic,
          audience,
          trend,
          objective,
          product,
          platform,
          tone,
          captionLength: length,
          hashtagCount: count,
        }),
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Generator gagal");
      }

      setResult(data);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Tidak dapat menghubungi AI");
    } finally {
      setLoading(false);
    }
  }

  const text = result
    ? [
        result.caption,
        result.cta,
        "",
        result.hashtags.map((hashtag) => `#${hashtag.replace(/^#/, "")}`).join(" "),
        "",
        "Alternatif hook:",
        ...result.hooks,
        "",
        "Tips:",
        result.tips,
      ].join("\n")
    : "";

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setError("Clipboard tidak dapat diakses.");
    }
  }

  return (
    <DashboardShell
      activePage="caption-generator"
      title="Caption & Hashtag Generator"
      description="Buat caption, hook, CTA, dan hashtag dari ide kontenmu."
    >
      <main className={styles.page}>
        <div className={styles.grid}>
          <section className={styles.formPanel}>
            <label>
              Topik / ide konten
              <textarea
                rows={4}
                maxLength={2000}
                value={topic}
                onChange={(event) => setTopic(event.target.value)}
                placeholder="Contoh: tips memilih batu alam untuk halaman rumah"
              />
            </label>
            <label>
              Target audiens
              <input
                value={audience}
                onChange={(event) => setAudience(event.target.value)}
                placeholder="Contoh: pemilik rumah"
              />
            </label>
            <label>
              Tren/audio FYP (opsional)
              <input
                value={trend}
                onChange={(event) => setTrend(event.target.value)}
                maxLength={500}
                placeholder="Contoh: sound atau format tren yang ingin dipakai"
              />
            </label>
            <label>
              Produk / brand
              <input
                value={product}
                onChange={(event) => setProduct(event.target.value)}
                placeholder="Opsional"
              />
            </label>
            <label>
              Tujuan
              <select value={objective} onChange={(event) => setObjective(event.target.value)}>
                <option>Meningkatkan engagement</option>
                <option>Promosi produk</option>
                <option>Meningkatkan awareness</option>
                <option>Edukasional</option>
                <option>Mendorong penjualan</option>
                <option>Mendapatkan leads</option>
              </select>
            </label>
            <div className={styles.two}>
              <label>
                Platform
                <select value={platform} onChange={(event) => setPlatform(event.target.value)}>
                  <option>Instagram</option>
                  <option>TikTok</option>
                  <option>Facebook</option>
                </select>
              </label>
              <label>
                Gaya bahasa
                <select value={tone} onChange={(event) => setTone(event.target.value)}>
                  <option>Natural dan friendly</option>
                  <option>Profesional</option>
                  <option>Persuasif</option>
                  <option>Lucu dan santai</option>
                  <option>Minimalis</option>
                  <option>Storytelling</option>
                  <option>Premium / elegan</option>
                </select>
              </label>
            </div>
            <div className={styles.two}>
              <label>
                Panjang caption
                <select value={length} onChange={(event) => setLength(event.target.value)}>
                  <option>Singkat</option>
                  <option>Sedang</option>
                  <option>Panjang</option>
                </select>
              </label>
              <label>
                Jumlah hashtag
                <select value={count} onChange={(event) => setCount(Number(event.target.value))}>
                  {[5, 10, 15, 20, 25, 30].map((number) => (
                    <option key={number} value={number}>
                      {number}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <button
              className={styles.generate}
              disabled={!topic.trim() || loading}
              onClick={generate}
            >
              {loading ? (
                <>
                  <LoaderCircle size={17} className={styles.spin} /> Sedang membuat...
                </>
              ) : (
                <>
                  <Sparkles size={17} /> Generate Caption
                </>
              )}
            </button>
            {error && <p className={styles.error} role="alert">{error}</p>}
            <p className={styles.note}>
              AI menyesuaikan ide dengan audiens dan platform. Tren real-time tidak diambil;
              isi tren/audio di atas jika ingin menggunakannya.
            </p>
          </section>

          <section className={styles.resultPanel}>
            {!result ? (
              <div className={styles.empty}>
                <Sparkles size={28} />
                <h2>Hasil akan muncul di sini</h2>
                <p>Isi topik dan tekan Generate Caption.</p>
              </div>
            ) : (
              <>
                <div className={styles.resultHead}>
                  <h2>Caption</h2>
                  <button onClick={copy}>
                    <Copy size={15} /> {copied ? "Tersalin!" : "Salin semua"}
                  </button>
                </div>
                <div className={styles.caption}>{result.caption}</div>
                <h3>Alternatif hook</h3>
                <ul>
                  {result.hooks.map((hook, index) => <li key={index}>{hook}</li>)}
                </ul>
                <h3>CTA</h3>
                <p>{result.cta}</p>
                <h3>Hashtag ({result.hashtags.length})</h3>
                <div className={styles.hashtags}>
                  {result.hashtags.map((hashtag, index) => (
                    <span key={index}>#{hashtag.replace(/^#/, "")}</span>
                  ))}
                </div>
                <h3>Tips</h3>
                <p>{result.tips}</p>
              </>
            )}
          </section>
        </div>
      </main>
    </DashboardShell>
  );
}
