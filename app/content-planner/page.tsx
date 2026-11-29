"use client";

// Ini untuk membuat halaman Content Planner dan Feed Stylist.
import { type ChangeEvent, type DragEvent, useEffect, useMemo, useState } from "react";
import NextImage from "next/image";
import {
  ArrowDown,
  ArrowUp,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  ImagePlus,
  Camera,
  Lightbulb,
  Monitor,
  Move,
  Palette,
  Pencil,
  Plus,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
  WandSparkles,
  X,
} from "lucide-react";
import styles from "./content-planner.module.css";
import DashboardShell from "../dashboard-shell";

type FeedStyle = "organized" | "natural";
type ViewMode = "desktop" | "mobile";
type PostStatus = "draft" | "scheduled" | "published";

type PlannerPost = {
  id: string;
  title: string;
  caption?: string;
  image: string;
  date: string;
  time: string;
  format: "Foto" | "Carousel" | "Reels";
  status: PostStatus;
};

type FeedAnalysis = {
  overallScore: number;
  summary: string;
  recommendation: string;
  recommendations: string[];
  imageNotes: string[];
  captionIdeas: string[];
};

type SavedPlanner = {
  posts: PlannerPost[];
  style: FeedStyle;
};

const STORAGE_KEY = "one-dashboard-content-planner-v1";
const DATABASE_NAME = "one-dashboard-content-planner";
const DATABASE_STORE = "planner";
const SUPPORTED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
let plannerSaveQueue: Promise<void> = Promise.resolve();

const formatTanggal = (date: string) =>
  date
    ? new Date(date + "T00:00:00").toLocaleDateString("id-ID", {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : "Belum dijadwalkan";

function buatId() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : String(Date.now()) + Math.random().toString(16).slice(2);
}

async function kompresGambar(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 1000 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Browser tidak dapat memproses gambar.");
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.62);
  } finally {
    bitmap.close();
  }
}

function kecilkanUntukAnalisis(src: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      try {
        const scale = Math.min(1, 768 / Math.max(image.naturalWidth, image.naturalHeight));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
        const context = canvas.getContext("2d");
        if (!context) throw new Error("Browser tidak dapat menyiapkan foto untuk analisis.");
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.48));
      } catch {
        reject(new Error("Foto tidak dapat disiapkan untuk analisis."));
      }
    };
    image.onerror = () => reject(new Error("Foto tidak dapat dibaca untuk analisis."));
    image.src = src;
  });
}

function openPlannerDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(DATABASE_STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Planner database could not be opened."));
  });
}

function isPlannerPost(value: unknown): value is PlannerPost {
  if (typeof value !== "object" || value === null) return false;
  const post = value as Record<string, unknown>;
  return (
    typeof post.id === "string" &&
    typeof post.title === "string" &&
    (post.caption === undefined || typeof post.caption === "string") &&
    typeof post.image === "string" &&
    typeof post.date === "string" &&
    typeof post.time === "string" &&
    ["Foto", "Carousel", "Reels"].includes(String(post.format)) &&
    ["draft", "scheduled", "published"].includes(String(post.status))
  );
}

function parseSavedPlanner(value: unknown): SavedPlanner | null {
  if (typeof value !== "object" || value === null) return null;
  const saved = value as Record<string, unknown>;
  if (!Array.isArray(saved.posts) || !saved.posts.every(isPlannerPost)) return null;
  return {
    posts: saved.posts,
    style: saved.style === "organized" ? "organized" : "natural",
  };
}

async function loadPlannerFromDatabase(): Promise<SavedPlanner | null> {
  const database = await openPlannerDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(DATABASE_STORE, "readonly");
    const request = transaction.objectStore(DATABASE_STORE).get("state");
    request.onsuccess = () => {
      database.close();
      resolve(parseSavedPlanner(request.result));
    };
    request.onerror = () => {
      database.close();
      reject(request.error ?? new Error("Planner data could not be read."));
    };
  });
}

function savePlannerToDatabase(value: SavedPlanner): Promise<void> {
  const save = plannerSaveQueue.catch(() => undefined).then(async () => {
    const database = await openPlannerDatabase();
    return new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(DATABASE_STORE, "readwrite");
      transaction.objectStore(DATABASE_STORE).put(value, "state");
      transaction.oncomplete = () => {
        database.close();
        resolve();
      };
      transaction.onerror = () => {
        database.close();
        reject(transaction.error ?? new Error("Planner data could not be saved."));
      };
      transaction.onabort = () => {
        database.close();
        reject(transaction.error ?? new Error("Planner data could not be saved."));
      };
    });
  });
  plannerSaveQueue = save;
  return save;
}

function loadLegacyPlanner(): SavedPlanner | null {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (!saved) return null;
  return parseSavedPlanner(JSON.parse(saved));
}

function isJadwalMendatang(date: string, time: string) {
  const scheduledAt = new Date(`${date}T${time}:00`);
  return Number.isFinite(scheduledAt.getTime()) && scheduledAt.getTime() > Date.now();
}

export default function ContentPlannerPage() {
  const [posts, setPosts] = useState<PlannerPost[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [storageMode, setStorageMode] = useState<"indexeddb" | "local">("indexeddb");
  const [style, setStyle] = useState<FeedStyle>("natural");
  const [view, setView] = useState<ViewMode>("desktop");
  const [month, setMonth] = useState(new Date(2000, 0, 1));
  const [calendarReady, setCalendarReady] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editingPostId, setEditingPostId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [caption, setCaption] = useState("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("19:00");
  const [format, setFormat] = useState<PlannerPost["format"]>("Foto");
  const [status, setStatus] = useState<PostStatus>("draft");
  const [image, setImage] = useState("");
  const [imageName, setImageName] = useState("");
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [analyzing, setAnalyzing] = useState(false);
  const [analysis, setAnalysis] = useState<FeedAnalysis | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const now = new Date();
      setMonth(new Date(now.getFullYear(), now.getMonth(), 1));
      setCalendarReady(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    let active = true;
    async function loadSavedPlanner() {
      let saved: SavedPlanner | null = null;
      try {
        saved = await loadPlannerFromDatabase();
        if (!saved) {
          saved = loadLegacyPlanner();
          if (saved) {
            await savePlannerToDatabase(saved);
            localStorage.removeItem(STORAGE_KEY);
          }
        }
      } catch {
        setStorageMode("local");
        try {
          saved = loadLegacyPlanner();
          setMessage("Penyimpanan browser lanjutan tidak tersedia; data memakai penyimpanan lokal dengan kapasitas lebih kecil.");
        } catch {
          setMessage("Data tersimpan tidak dapat dibaca. Silakan buat susunan baru.");
        }
      }
      if (!active) return;
      if (saved) {
        setPosts(saved.posts);
        setStyle(saved.style);
      }
      setLoaded(true);
    }

    void loadSavedPlanner();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!loaded) return;
    const save = async () => {
      try {
        const value = { posts, style };
        if (storageMode === "indexeddb") {
          await savePlannerToDatabase(value);
        } else {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
        }
      } catch {
        setMessage("Perubahan tidak tersimpan. Periksa ruang penyimpanan browser lalu coba lagi.");
      }
    };
    void save();
  }, [posts, style, loaded, storageMode]);

  // Urutan feed selalu mengikuti susunan manual pengguna, apa pun gaya yang dipilih.
  const orderedPosts = posts;

  const scheduledPosts = posts.filter((post) => post.status === "scheduled").length;
  const publishedPosts = posts.filter((post) => post.status === "published").length;
  const draftPosts = posts.filter((post) => post.status === "draft").length;

  const monthLabel = month.toLocaleDateString("id-ID", {
    month: "long",
    year: "numeric",
  });
  const calendarCells = useMemo(() => {
    const firstDay = new Date(month.getFullYear(), month.getMonth(), 1).getDay();
    const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    return [
      ...Array.from({ length: firstDay }, () => 0),
      ...Array.from({ length: daysInMonth }, (_, index) => index + 1),
    ];
  }, [month]);

  const postsOnDay = (day: number) => {
    const key = [
      month.getFullYear(),
      String(month.getMonth() + 1).padStart(2, "0"),
      String(day).padStart(2, "0"),
    ].join("-");
    return posts.filter((post) => post.status === "scheduled" && post.date === key).length;
  };

  function openAddForm() {
    setEditingPostId(null);
    setTitle("");
    setCaption("");
    setDate("");
    setTime("19:00");
    setFormat("Foto");
    setStatus("draft");
    setImage("");
    setImageName("");
    setShowForm(true);
  }

  function openEditForm(post: PlannerPost) {
    setEditingPostId(post.id);
    setTitle(post.title);
    setCaption(post.caption ?? "");
    setDate(post.date);
    setTime(post.time);
    setFormat(post.format);
    setStatus(post.status);
    setImage(post.image);
    setImageName("Foto tersimpan");
    setShowForm(true);
  }

  function closeForm() {
    setShowForm(false);
    setEditingPostId(null);
  }

  // Ini untuk mengimpor beberapa foto feed lama sekaligus sebagai postingan yang sudah dipublikasikan.
  async function handleBulkImages(event: ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(event.target.files ?? []);
    const valid = selected
      .filter((file) => SUPPORTED_IMAGE_TYPES.has(file.type) && file.size <= 8 * 1024 * 1024)
      .slice(0, 15);

    if (!valid.length) {
      setMessage("Pilih foto JPG, PNG, atau WebP maksimal 8 MB per foto.");
      event.target.value = "";
      return;
    }

    try {
      const results = await Promise.all(valid.map(async (file) => {
        try {
          const dataUrl = await kompresGambar(file);
          return {
            id: buatId(),
            title: file.name.replace(/\.[^.]+$/, ""),
            image: dataUrl,
            date: "",
            time: "19:00",
            format: "Foto" as const,
            status: "published" as const,
          };
        } catch {
          return null;
        }
      }));
      const imported = results.filter((post): post is NonNullable<typeof post> => post !== null);
      if (imported.length) {
        setPosts((current) => [...current, ...imported]);
        setAnalysis(null);
      }
      const skipped = selected.length - imported.length;
      if (imported.length && skipped) {
        setMessage(`${imported.length} foto berhasil diimpor; ${skipped} foto dilewati karena batas jumlah, format, ukuran, atau gagal diproses.`);
      } else if (imported.length) {
        setMessage(imported.length + " foto berhasil diimpor. Susun ulang dengan drag & drop.");
      } else {
        setMessage("Foto gagal diproses. Coba unggah JPG, PNG, atau WebP.");
      }
    } finally {
      event.target.value = "";
    }
  }

  async function handleImage(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!SUPPORTED_IMAGE_TYPES.has(file.type)) {
      setMessage("Format yang didukung hanya JPG, PNG, atau WebP.");
      event.target.value = "";
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setMessage("Ukuran foto maksimal 8 MB sebelum dikompres.");
      event.target.value = "";
      return;
    }
    try {
      const result = await kompresGambar(file);
      setImage(result);
      setImageName(file.name);
    } catch {
      setMessage("Foto tidak dapat diproses oleh browser ini.");
    } finally {
      event.target.value = "";
    }
  }

  function tambahPost() {
    if (!image) {
      setMessage("Unggah foto terlebih dahulu untuk menambahkannya ke feed.");
      return;
    }
    if (!title.trim()) {
      setMessage("Isi judul atau catatan singkat untuk konten ini.");
      return;
    }
    const nextStatus = date && status === "draft" ? "scheduled" : status;
    if (nextStatus === "scheduled" && !date) {
      setMessage("Pilih tanggal posting sebelum menandai konten sebagai terjadwal.");
      return;
    }
    if (nextStatus === "scheduled" && !isJadwalMendatang(date, time)) {
      setMessage("Tanggal dan jam posting terjadwal harus berada di masa depan.");
      return;
    }
    const nextPost: PlannerPost = {
      id: editingPostId ?? buatId(),
      title: title.trim(),
      caption: caption.trim(),
      image,
      date,
      time,
      format,
      status: nextStatus,
    };
    setPosts((current) =>
      editingPostId
        ? current.map((post) => post.id === editingPostId ? nextPost : post)
        : [...current, nextPost]
    );
    setAnalysis(null);
    setTitle("");
    setCaption("");
    setDate("");
    setTime("19:00");
    setFormat("Foto");
    setStatus("draft");
    setImage("");
    setImageName("");
    closeForm();
    setMessage(editingPostId ? "Konten berhasil diperbarui." : "Konten berhasil ditambahkan ke feed planner.");
  }

  // Ini untuk memindahkan urutan feed dengan drag and drop.
  function pindahkan(dragId: string, targetId: string) {
    if (!dragId || dragId === targetId) return;
    setPosts((current) => {
      const next = [...current];
      const from = next.findIndex((post) => post.id === dragId);
      const to = next.findIndex((post) => post.id === targetId);
      if (from < 0 || to < 0) return current;
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
    setAnalysis(null);
  }

  function handleDrop(event: DragEvent<HTMLDivElement>, targetId: string) {
    event.preventDefault();
    const sourceId = event.dataTransfer.getData("text/plain") || draggedId;
    if (sourceId) pindahkan(sourceId, targetId);
    setDraggedId(null);
  }

  function ubahStatus(id: string, nextStatus: PostStatus) {
    const post = posts.find((item) => item.id === id);
    if (!post) return;
    if (nextStatus === "scheduled" && !post.date) {
      setMessage("Tambahkan tanggal dan jam melalui formulir konten sebelum menjadwalkan.");
      return;
    }
    if (nextStatus === "scheduled" && !isJadwalMendatang(post.date, post.time)) {
      setMessage("Tanggal dan jam posting terjadwal harus berada di masa depan.");
      return;
    }
    setPosts((current) =>
      current.map((post) =>
        post.id === id ? { ...post, status: nextStatus } : post
      )
    );
  }

  // Ini untuk menghapus satu konten dari perencanaan.
  function hapusPost(id: string) {
    setPosts((current) => current.filter((post) => post.id !== id));
    setAnalysis(null);
  }

  // Ini untuk menggeser konten satu posisi ke atas atau ke bawah.
  function geserPost(id: string, direction: -1 | 1) {
    setPosts((current) => {
      const index = current.findIndex((post) => post.id === id);
      const target = index + direction;
      if (index < 0 || target < 0 || target >= current.length) return current;
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
    setAnalysis(null);
  }

  async function jalankanAnalisis() {
    const postsToAnalyze = posts.slice(0, 8);
    setAnalyzing(true);
    setAnalysis(null);
    try {
      const imageDataUrls = await Promise.all(
        postsToAnalyze.map((post) => kecilkanUntukAnalisis(post.image)),
      );
      const response = await fetch("/api/content-planner/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          style,
          posts: postsToAnalyze.map(({ title, format }, index) => ({
            title,
            format,
            imageDataUrl: imageDataUrls[index],
          })),
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(typeof result.error === "string" ? result.error : "Analisis Gemini gagal.");
      }
      setAnalysis(result as FeedAnalysis);
      setMessage("Analisis visual Gemini selesai.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Analisis Gemini gagal. Coba lagi.");
    } finally {
      setAnalyzing(false);
    }
  }

  return (
    <DashboardShell
      activePage="content-planner"
      title="Content Planner"
      description="Rencanakan postingan dan rapikan tampilan feed Instagram."
      actions={
        <button className={styles.primaryButton} onClick={openAddForm}>
          <Plus size={17} /> Tambah konten
        </button>
      }
    >
      <div className={styles.page}>
      <section className={styles.stats}>
        <article><span>Total konten</span><strong>{posts.length}</strong><small>Di dalam feed planner</small></article>
        <article><span>Terjadwal</span><strong>{scheduledPosts}</strong><small>Memiliki tanggal posting</small></article>
        <article><span>Sudah diposting</span><strong>{publishedPosts}</strong><small>Ditandai secara manual</small></article>
        <article><span>Draft</span><strong>{draftPosts}</strong><small>Belum memiliki jadwal</small></article>
      </section>

      {message && (
        <div className={styles.notice} role="status">
          <span>{message}</span>
          <button onClick={() => setMessage("")} aria-label="Tutup pesan"><X size={16} /></button>
        </div>
      )}

      <div className={styles.workspace}>
        <section className={styles.feedPanel}>
          <div className={styles.panelHeader}>
            <div>
              <p className={styles.eyebrow}>VISUAL PLANNER</p>
              <h2>Preview Instagram Feed</h2>
              <p>Atur foto dan lihat gambaran grid sebelum diposting.</p>
            </div>
            <div className={styles.viewSwitch}>
              <button className={view === "desktop" ? styles.activeView : ""} onClick={() => setView("desktop")} aria-label="Preview desktop"><Monitor size={16}/><span>Desktop</span></button>
              <button className={view === "mobile" ? styles.activeView : ""} onClick={() => setView("mobile")} aria-label="Preview mobile"><Smartphone size={16}/><span>HP</span></button>
            </div>
          </div>

          <div className={styles.styleSwitch}>
            <button className={style === "organized" ? styles.activeStyle : ""} onClick={() => { setStyle("organized"); setAnalysis(null); }}>
              <Palette size={17}/><span><strong>Organized</strong><small>Teratur & konsisten</small></span>
            </button>
            <button className={style === "natural" ? styles.activeStyle : ""} onClick={() => { setStyle("natural"); setAnalysis(null); }}>
              <Sparkles size={17}/><span><strong>Natural</strong><small>Bebas & organik</small></span>
            </button>
          </div>

          <div className={styles.importRow}>
            <label className={styles.bulkImport}>
              <Upload size={15}/> Import foto feed lama
              <input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={handleBulkImages}/>
            </label>
            <span>Impor hingga 15 foto sekaligus · Maksimal 8 MB per foto</span>
          </div>

          <div className={styles.previewOuter}>
            <div className={view === "mobile" ? styles.phonePreview : styles.desktopPreview}>
              <div className={styles.profileBar}>
                <div className={styles.profileAvatar}><Camera size={20}/></div>
                <div><strong>@instagram_anda</strong><span>Feed preview · {posts.length} postingan</span></div>
              </div>
              <div className={styles.feedGrid}>
                {orderedPosts.map((post, index) => (
                  <div
                    key={post.id}
                    className={styles.feedTile}
                    draggable
                    onDragStart={(event) => {
                      event.dataTransfer.setData("text/plain", post.id);
                      event.dataTransfer.effectAllowed = "move";
                      setDraggedId(post.id);
                    }}
                    onDragOver={(event) => event.preventDefault()}
                    onDrop={(event) => handleDrop(event, post.id)}
                    onDragEnd={() => setDraggedId(null)}
                    title="Tarik untuk mengubah posisi"
                  >
                    <NextImage src={post.image} alt={post.title} width={1000} height={1000} unoptimized/>
                    <span className={styles.tileIndex}>{index + 1}</span>
                    <span className={styles.tileFormat}>{post.format}</span>
                    <button className={styles.tileDelete} onClick={() => hapusPost(post.id)} aria-label={"Hapus " + post.title}><X size={14}/></button>
                  </div>
                ))}
                {orderedPosts.length === 0 && (
                  <div className={styles.emptyFeed}>
                    <ImagePlus size={30}/>
                    <strong>Feed kamu dimulai di sini</strong>
                    <span>Unggah beberapa foto untuk mencoba susunan feed.</span>
                    <button onClick={openAddForm}><Plus size={15}/> Tambah foto pertama</button>
                  </div>
                )}
              </div>
              <div className={styles.feedFooter}>Preview susunan · Bukan feed Instagram live</div>
            </div>
          </div>
          <div className={styles.feedHint}><Move size={15}/> Tarik foto untuk mengubah urutan. Di HP, gunakan tombol panah pada daftar konten.</div>
        </section>

        <aside className={styles.sideColumn}>
          <section className={styles.aiPanel}>
            <div className={styles.aiTitle}><div><WandSparkles size={18}/></div><span><strong>AI Feed Stylist</strong><small>Rekomendasi visual awal</small></span></div>
            <div className={styles.scoreRow}><span>Skor evaluasi Gemini</span><strong>{analysis ? analysis.overallScore + "/100" : "—"}</strong></div>
            <div className={styles.scoreTrack}><span style={{ width: (analysis?.overallScore ?? 0) + "%" }}/></div>
            {analysis ? (
              <div className={styles.analysisSection} aria-live="polite">
                <strong>Penilaian</strong>
                <p className={styles.aiSummary}>{analysis.summary}</p>
              </div>
            ) : (
              <p className={styles.aiSummary}>
                Jalankan analisis untuk mendapatkan evaluasi visual dari foto feed kamu.
              </p>
            )}
            {analysis ? (
              <div className={styles.analysisSection}>
                <strong>Saran</strong>
                <ul>{(analysis.recommendations?.length ? analysis.recommendations : [analysis.recommendation]).map((item, index) => (
                  <li key={`${index}-${item}`}>{item}</li>
                ))}</ul>
              </div>
            ) : (
              <div className={styles.tipBox}>
                <Lightbulb size={17}/>
                <p>Gemini akan memberikan saran perbaikan visual dan ide konten.</p>
              </div>
            )}
            <button className={styles.aiButton} onClick={jalankanAnalisis} disabled={analyzing || posts.length === 0}>
              <Sparkles size={16}/>{analyzing ? "Menganalisis dengan Gemini..." : "Analisis & beri rekomendasi"}
            </button>
            {analysis && (
              <>
                <div className={styles.analysisList}>
                  <strong>Catatan per foto</strong>
                  <ul>{analysis.imageNotes.map((note, index) => <li key={`${index}-${note}`}>{note}</li>)}</ul>
                </div>
                <div className={styles.analysisList}>
                  <strong>Ide caption</strong>
                  <ul>{analysis.captionIdeas.map((idea, index) => <li key={`${index}-${idea}`}>{idea}</li>)}</ul>
                </div>
              </>
            )}
            <small className={styles.disclaimer}>Gemini 3.5 Flash-Lite mengevaluasi hingga 8 foto per permintaan. Foto dikirim ke Google Gemini untuk dianalisis.</small>
          </section>

          <section className={styles.calendarPanel}>
            <div className={styles.calendarHeader}>
              <div><p className={styles.eyebrow}>PUBLISHING PLAN</p><h3>Kalender konten</h3></div>
              <div className={styles.monthNav}>
                <button disabled={!calendarReady} onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))} aria-label="Bulan sebelumnya"><ChevronLeft size={17}/></button>
                <button disabled={!calendarReady} onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))} aria-label="Bulan berikutnya"><ChevronRight size={17}/></button>
              </div>
            </div>
            <strong className={styles.monthName}>{calendarReady ? monthLabel : "Memuat kalender..."}</strong>
            <div className={styles.calendarGrid}>
              {["Min","Sen","Sel","Rab","Kam","Jum","Sab"].map((day) => <span key={day} className={styles.weekday}>{day}</span>)}
              {calendarReady && calendarCells.map((day, index) => (
                <span key={index} className={day ? styles.calendarDay : styles.calendarBlank}>
                  {day || ""}
                  {day > 0 && postsOnDay(day) > 0 && <i/>}
                </span>
              ))}
            </div>
            <p className={styles.calendarNote}><CalendarDays size={14}/> Titik menandakan tanggal yang memiliki rencana konten.</p>
          </section>
        </aside>
      </div>

      <section className={styles.listPanel}>
        <div className={styles.panelHeader}>
          <div><p className={styles.eyebrow}>CONTENT LIBRARY</p><h2>Daftar konten</h2><p>Atur tanggal, status, dan urutan postingan.</p></div>
          <button className={styles.secondaryButton} onClick={openAddForm}><Upload size={16}/> Upload konten</button>
        </div>
        {posts.length === 0 ? (
          <div className={styles.emptyList}>Belum ada konten. Tambahkan foto untuk mulai menyusun feed.</div>
        ) : (
          <div className={styles.postList}>
            {posts.map((post, index) => (
              <article className={styles.postRow} key={post.id}>
                <NextImage src={post.image} alt={post.title} width={100} height={100} unoptimized/>
                <div className={styles.postDetails}>
                  <strong>{post.title}</strong>
                  <span>{post.format} · {formatTanggal(post.date)} {post.date ? "· " + post.time : ""}</span>
                  {post.caption && <span className={styles.postCaption}>{post.caption}</span>}
                </div>
                <select value={post.status} onChange={(event) => ubahStatus(post.id, event.target.value as PostStatus)} aria-label={"Status " + post.title}>
                  <option value="draft">Draft</option><option value="scheduled">Terjadwal</option><option value="published">Published</option>
                </select>
                <div className={styles.rowActions}>
                  <button onClick={() => openEditForm(post)} aria-label={"Edit " + post.title}><Pencil size={15}/></button>
                  <button onClick={() => geserPost(post.id, -1)} disabled={index === 0} aria-label="Geser ke atas"><ArrowUp size={16}/></button>
                  <button onClick={() => geserPost(post.id, 1)} disabled={index === posts.length - 1} aria-label="Geser ke bawah"><ArrowDown size={16}/></button>
                  <button onClick={() => hapusPost(post.id)} aria-label="Hapus konten"><Trash2 size={16}/></button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <footer className={styles.footerNote}>
        <span>Content Planner · One Dashboard</span>
        <span>Perubahan tersimpan otomatis di browser ini.</span>
      </footer>

      {showForm && (
        <div className={styles.modalBackdrop} onMouseDown={(event) => { if (event.target === event.currentTarget) closeForm(); }}>
          <section className={styles.modal} role="dialog" aria-modal="true" aria-labelledby="add-content-title">
            <div className={styles.modalHeader}><div><p className={styles.eyebrow}>CONTENT STUDIO</p><h2 id="add-content-title">{editingPostId ? "Edit konten" : "Tambah konten ke feed"}</h2></div><button onClick={closeForm} aria-label="Tutup"><X size={20}/></button></div>
            <label className={styles.uploadBox}>
              {image ? <NextImage src={image} alt="Preview upload" width={1000} height={1000} unoptimized/> : <><ImagePlus size={27}/><strong>Pilih foto dari perangkat</strong><span>JPG, PNG, WebP · Maksimal 8 MB, otomatis dikompres</span></>}
              <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleImage}/>
            </label>
            {imageName && <p className={styles.fileName}><Check size={14}/>{imageName}</p>}
            <label className={styles.fieldLabel}>Judul / catatan konten<input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Contoh: Produk terbaru bulan ini"/></label>
            <label className={styles.fieldLabel}>Caption
              <textarea value={caption} onChange={(event) => setCaption(event.target.value)} maxLength={2200} rows={4} placeholder="Tulis caption untuk postingan ini (opsional)"/>
            </label>
            <div className={styles.formGrid}>
              <label className={styles.fieldLabel}>Format<select value={format} onChange={(event) => setFormat(event.target.value as PlannerPost["format"])}><option>Foto</option><option>Carousel</option><option>Reels</option></select></label>
              <label className={styles.fieldLabel}>Status<select value={status} onChange={(event) => setStatus(event.target.value as PostStatus)}><option value="draft">Draft</option><option value="scheduled">Terjadwal</option><option value="published">Published</option></select></label>
              <label className={styles.fieldLabel}>Tanggal posting<input type="date" value={date} onChange={(event) => setDate(event.target.value)}/></label>
              <label className={styles.fieldLabel}>Jam posting<input type="time" value={time} onChange={(event) => setTime(event.target.value)}/></label>
            </div>
            <div className={styles.modalActions}><button className={styles.cancelButton} onClick={closeForm}>Batal</button><button className={styles.primaryButton} onClick={tambahPost}><Plus size={16}/>{editingPostId ? "Simpan perubahan" : "Simpan konten"}</button></div>
          </section>
        </div>
      )}
      </div>
    </DashboardShell>
  );
}
