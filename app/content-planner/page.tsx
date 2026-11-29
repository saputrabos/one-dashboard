"use client";

// Ini untuk membuat halaman Content Planner dan Feed Stylist.
import { type ChangeEvent, type DragEvent, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowDown,
  ArrowLeft,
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
  Plus,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
  WandSparkles,
  X,
} from "lucide-react";
import styles from "./content-planner.module.css";

type FeedStyle = "organized" | "natural";
type ViewMode = "desktop" | "mobile";
type PostStatus = "draft" | "scheduled" | "published";

type PlannerPost = {
  id: string;
  title: string;
  image: string;
  date: string;
  time: string;
  format: "Foto" | "Carousel" | "Reels";
  status: PostStatus;
  color: string;
};

const STORAGE_KEY = "one-dashboard-content-planner-v1";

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

// Ini untuk mengecilkan gambar sebelum disimpan agar penyimpanan browser lebih hemat.
async function kompresGambar(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1000 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");
  if (!context) {
    bitmap.close();
    throw new Error("Browser tidak dapat memproses gambar.");
  }
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.72);
}

// Ini untuk membaca warna rata-rata gambar sebagai dasar rekomendasi visual.
function bacaWarnaGambar(src: string): Promise<string> {
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = 12;
        canvas.height = 12;
        const context = canvas.getContext("2d");
        if (!context) return resolve("#d9dce3");
        context.drawImage(image, 0, 0, 12, 12);
        const pixels = context.getImageData(0, 0, 12, 12).data;
        let red = 0;
        let green = 0;
        let blue = 0;
        let count = 0;
        for (let i = 0; i < pixels.length; i += 4) {
          if (pixels[i + 3] < 100) continue;
          red += pixels[i];
          green += pixels[i + 1];
          blue += pixels[i + 2];
          count += 1;
        }
        if (!count) return resolve("#d9dce3");
        const hex = [red, green, blue]
          .map((value) => Math.round(value / count).toString(16).padStart(2, "0"))
          .join("");
        resolve("#" + hex);
      } catch {
        resolve("#d9dce3");
      }
    };
    image.onerror = () => resolve("#d9dce3");
    image.src = src;
  });
}

function jarakWarna(a: string, b: string) {
  const parse = (value: string) => [
    parseInt(value.slice(1, 3), 16),
    parseInt(value.slice(3, 5), 16),
    parseInt(value.slice(5, 7), 16),
  ];
  const first = parse(a);
  const second = parse(b);
  return Math.sqrt(
    first.reduce((sum, value, index) => sum + (value - second[index]) ** 2, 0)
  );
}

export default function ContentPlannerPage() {
  const [posts, setPosts] = useState<PlannerPost[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [style, setStyle] = useState<FeedStyle>("natural");
  const [view, setView] = useState<ViewMode>("desktop");
  // Ini untuk menghindari penggunaan waktu saat prerender dan mismatch hydration.
  const [month, setMonth] = useState(new Date(2000, 0, 1));

  // Ini untuk mengatur bulan kalender ke bulan saat ini setelah komponen terpasang.
  useEffect(() => {
    const now = new Date();
    setMonth(new Date(now.getFullYear(), now.getMonth(), 1));
  }, []);
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("19:00");
  const [format, setFormat] = useState<PlannerPost["format"]>("Foto");
  const [status, setStatus] = useState<PostStatus>("draft");
  const [image, setImage] = useState("");
  const [imageName, setImageName] = useState("");
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [analyzing, setAnalyzing] = useState(false);

  // Ini untuk memuat susunan feed yang pernah disimpan di browser.
  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed.posts)) setPosts(parsed.posts);
        if (parsed.style === "organized" || parsed.style === "natural") {
          setStyle(parsed.style);
        }
      }
    } catch {
      setMessage("Data tersimpan tidak dapat dibaca. Silakan buat susunan baru.");
    } finally {
      setLoaded(true);
    }
  }, []);

  // Ini untuk menyimpan perubahan susunan feed secara otomatis.
  useEffect(() => {
    if (!loaded) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ posts, style }));
    } catch {
      setMessage("Penyimpanan browser penuh. Hapus beberapa foto lalu coba lagi.");
    }
  }, [posts, style, loaded]);

  // Urutan feed selalu mengikuti susunan manual pengguna, apa pun gaya yang dipilih.
  const orderedPosts = posts;

  const scheduledPosts = posts.filter((post) => post.status === "scheduled").length;
  const publishedPosts = posts.filter((post) => post.status === "published").length;
  const draftPosts = posts.filter((post) => post.status === "draft").length;

  const colorAnalysis = useMemo(() => {
    if (posts.length < 2) {
      return {
        score: posts.length ? 70 : 0,
        text: "Tambahkan minimal dua foto agar keseimbangan warna bisa dibandingkan.",
        tip: "Coba unggah beberapa foto dengan suasana dan warna yang berbeda.",
      };
    }
    const colors = posts.map((post) => post.color);
    let totalDistance = 0;
    let pairs = 0;
    for (let i = 0; i < colors.length; i += 1) {
      for (let j = i + 1; j < colors.length; j += 1) {
        totalDistance += jarakWarna(colors[i], colors[j]);
        pairs += 1;
      }
    }
    const average = totalDistance / Math.max(pairs, 1);
    const score = Math.max(48, Math.min(98, Math.round(100 - average / 4.8)));
    const text =
      average < 70
        ? "Palet warna terlihat cukup selaras dan konsisten."
        : average < 125
          ? "Warna cukup bervariasi, tetapi masih terasa seimbang."
          : "Feed punya variasi warna yang kuat dan karakter yang lebih spontan.";
    const tip =
      style === "organized"
        ? "Untuk gaya teratur, selingi foto dengan warna dominan berbeda agar grid tidak terasa berat di satu sisi."
        : "Untuk gaya natural, pertahankan variasi warna. Cukup hindari beberapa foto yang sangat mirip berdampingan.";
    return { score, text, tip };
  }, [posts, style]);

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
    return posts.filter((post) => post.date === key).length;
  };

  // Ini untuk mengimpor beberapa foto feed lama sekaligus sebagai postingan yang sudah dipublikasikan.
  async function handleBulkImages(event: ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(event.target.files ?? []);
    const tooLarge = selected.filter((file) => file.size > 8 * 1024 * 1024);
    const valid = selected
      .filter((file) => file.type.startsWith("image/") && file.size <= 8 * 1024 * 1024)
      .slice(0, 15);

    if (tooLarge.length) {
      setMessage("Beberapa foto dilewati karena ukurannya lebih dari 8 MB.");
    }
    if (!valid.length) {
      setMessage("Pilih foto JPG, PNG, atau WebP maksimal 8 MB per foto.");
      event.target.value = "";
      return;
    }

    try {
      const imported = await Promise.all(valid.map(async (file) => {
        const dataUrl = await kompresGambar(file);
        return {
          id: buatId(),
          title: file.name.replace(/\\.[^.]+$/, ""),
          image: dataUrl,
          date: "",
          time: "19:00",
          format: "Foto" as const,
          status: "published" as const,
          color: await bacaWarnaGambar(dataUrl),
        };
      }));
      setPosts((current) => [...current, ...imported]);
      setMessage(imported.length + " foto berhasil diimpor. Susun ulang dengan drag & drop.");
    } catch {
      setMessage("Foto gagal diproses. Coba unggah foto JPG, PNG, atau WebP.");
    } finally {
      event.target.value = "";
    }
  }

  // Ini untuk membaca foto yang dipilih dan membatasi ukuran file.
  async function handleImage(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setMessage("Pilih file gambar seperti JPG, PNG, atau WebP.");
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
      const color = await bacaWarnaGambar(result);
      setPendingColor(color);
    } catch {
      setMessage("Foto tidak dapat diproses oleh browser ini.");
    }
  }

  const [pendingColor, setPendingColor] = useState("#d9dce3");

  // Ini untuk menambahkan konten ke feed planner.
  function tambahPost() {
    if (!image) {
      setMessage("Unggah foto terlebih dahulu untuk menambahkannya ke feed.");
      return;
    }
    if (!title.trim()) {
      setMessage("Isi judul atau catatan singkat untuk konten ini.");
      return;
    }
    const nextPost: PlannerPost = {
      id: buatId(),
      title: title.trim(),
      image,
      date,
      time,
      format,
      status: date ? (status === "draft" ? "scheduled" : status) : "draft",
      color: pendingColor,
    };
    setPosts((current) => [...current, nextPost]);
    setTitle("");
    setDate("");
    setTime("19:00");
    setFormat("Foto");
    setStatus("draft");
    setImage("");
    setImageName("");
    setPendingColor("#d9dce3");
    setShowForm(false);
    setMessage("Konten berhasil ditambahkan ke feed planner.");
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
  }

  function handleDrop(event: DragEvent<HTMLDivElement>, targetId: string) {
    event.preventDefault();
    if (draggedId) pindahkan(draggedId, targetId);
    setDraggedId(null);
  }

  // Ini untuk mengubah status postingan.
  function ubahStatus(id: string, nextStatus: PostStatus) {
    setPosts((current) =>
      current.map((post) =>
        post.id === id ? { ...post, status: nextStatus } : post
      )
    );
  }

  // Ini untuk menghapus satu konten dari perencanaan.
  function hapusPost(id: string) {
    setPosts((current) => current.filter((post) => post.id !== id));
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
  }

  // Ini untuk menjalankan rekomendasi visual awal dari karakter warna feed.
  async function jalankanAnalisis() {
    setAnalyzing(true);
    await new Promise((resolve) => setTimeout(resolve, 450));
    setAnalyzing(false);
    setMessage(
      style === "organized"
        ? "Rekomendasi: gunakan ritme visual yang konsisten, selingi foto close-up dan wide shot, lalu pertahankan palet warna utama."
        : "Rekomendasi: pertahankan foto yang terasa autentik. Variasi warna tidak harus diseragamkan; perhatikan saja agar objek dan komposisi tidak berulang."
    );
  }

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div className={styles.headerLeft}>
          <Link href="/" className={styles.backLink}>
            <ArrowLeft size={17} /> Dashboard
          </Link>
          <div className={styles.heading}>
            <div className={styles.headingIcon}><Camera size={23} /></div>
            <div>
              <p className={styles.eyebrow}>ONE DASHBOARD / CONTENT STUDIO</p>
              <h1>Content Planner</h1>
              <p className={styles.subheading}>Rencanakan postingan dan rapikan tampilan feed Instagram.</p>
            </div>
          </div>
        </div>
        <button className={styles.primaryButton} onClick={() => setShowForm(true)}>
          <Plus size={17} /> Tambah konten
        </button>
      </header>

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
            <button className={style === "organized" ? styles.activeStyle : ""} onClick={() => setStyle("organized")}>
              <Palette size={17}/><span><strong>Organized</strong><small>Teratur & konsisten</small></span>
            </button>
            <button className={style === "natural" ? styles.activeStyle : ""} onClick={() => setStyle("natural")}>
              <Sparkles size={17}/><span><strong>Natural</strong><small>Bebas & organik</small></span>
            </button>
          </div>

          <div className={styles.importRow}>
            <label className={styles.bulkImport}>
              <Upload size={15}/> Import foto feed lama
              <input type="file" accept="image/*" multiple onChange={handleBulkImages}/>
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
                    onDragStart={() => setDraggedId(post.id)}
                    onDragOver={(event) => event.preventDefault()}
                    onDrop={(event) => handleDrop(event, post.id)}
                    onDragEnd={() => setDraggedId(null)}
                    title="Tarik untuk mengubah posisi"
                  >
                    <img src={post.image} alt={post.title}/>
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
                    <button onClick={() => setShowForm(true)}><Plus size={15}/> Tambah foto pertama</button>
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
            <div className={styles.scoreRow}><span>Visual harmony</span><strong>{colorAnalysis.score ? colorAnalysis.score + "/100" : "—"}</strong></div>
            <div className={styles.scoreTrack}><span style={{ width: colorAnalysis.score + "%" }}/></div>
            <p className={styles.aiSummary}>{colorAnalysis.text}</p>
            <div className={styles.tipBox}><Lightbulb size={17}/><p>{colorAnalysis.tip}</p></div>
            <button className={styles.aiButton} onClick={jalankanAnalisis} disabled={analyzing || posts.length === 0}>
              <Sparkles size={16}/>{analyzing ? "Menganalisis..." : "Beri rekomendasi"}
            </button>
            <small className={styles.disclaimer}>Analisis saat ini memakai karakter warna foto dan aturan visual lokal, belum memakai model AI eksternal.</small>
          </section>

          <section className={styles.calendarPanel}>
            <div className={styles.calendarHeader}>
              <div><p className={styles.eyebrow}>PUBLISHING PLAN</p><h3>Kalender konten</h3></div>
              <div className={styles.monthNav}>
                <button onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))} aria-label="Bulan sebelumnya"><ChevronLeft size={17}/></button>
                <button onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))} aria-label="Bulan berikutnya"><ChevronRight size={17}/></button>
              </div>
            </div>
            <strong className={styles.monthName}>{monthLabel}</strong>
            <div className={styles.calendarGrid}>
              {["Min","Sen","Sel","Rab","Kam","Jum","Sab"].map((day) => <span key={day} className={styles.weekday}>{day}</span>)}
              {calendarCells.map((day, index) => (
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
          <button className={styles.secondaryButton} onClick={() => setShowForm(true)}><Upload size={16}/> Upload konten</button>
        </div>
        {posts.length === 0 ? (
          <div className={styles.emptyList}>Belum ada konten. Tambahkan foto untuk mulai menyusun feed.</div>
        ) : (
          <div className={styles.postList}>
            {posts.map((post, index) => (
              <article className={styles.postRow} key={post.id}>
                <img src={post.image} alt={post.title}/>
                <div className={styles.postDetails}><strong>{post.title}</strong><span>{post.format} · {formatTanggal(post.date)} {post.date ? "· " + post.time : ""}</span></div>
                <select value={post.status} onChange={(event) => ubahStatus(post.id, event.target.value as PostStatus)} aria-label={"Status " + post.title}>
                  <option value="draft">Draft</option><option value="scheduled">Terjadwal</option><option value="published">Published</option>
                </select>
                <div className={styles.rowActions}>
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
        <div className={styles.modalBackdrop} onMouseDown={(event) => { if (event.target === event.currentTarget) setShowForm(false); }}>
          <section className={styles.modal} role="dialog" aria-modal="true" aria-labelledby="add-content-title">
            <div className={styles.modalHeader}><div><p className={styles.eyebrow}>CONTENT STUDIO</p><h2 id="add-content-title">Tambah konten ke feed</h2></div><button onClick={() => setShowForm(false)} aria-label="Tutup"><X size={20}/></button></div>
            <label className={styles.uploadBox}>
              {image ? <img src={image} alt="Preview upload"/> : <><ImagePlus size={27}/><strong>Pilih foto dari perangkat</strong><span>JPG, PNG, WebP · Maksimal 8 MB, otomatis dikompres</span></>}
              <input type="file" accept="image/*" onChange={handleImage}/>
            </label>
            {imageName && <p className={styles.fileName}><Check size={14}/>{imageName}</p>}
            <label className={styles.fieldLabel}>Judul / catatan konten<input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Contoh: Produk terbaru bulan ini"/></label>
            <div className={styles.formGrid}>
              <label className={styles.fieldLabel}>Format<select value={format} onChange={(event) => setFormat(event.target.value as PlannerPost["format"])}><option>Foto</option><option>Carousel</option><option>Reels</option></select></label>
              <label className={styles.fieldLabel}>Status<select value={status} onChange={(event) => setStatus(event.target.value as PostStatus)}><option value="draft">Draft</option><option value="scheduled">Terjadwal</option><option value="published">Published</option></select></label>
              <label className={styles.fieldLabel}>Tanggal posting<input type="date" value={date} onChange={(event) => setDate(event.target.value)}/></label>
              <label className={styles.fieldLabel}>Jam posting<input type="time" value={time} onChange={(event) => setTime(event.target.value)}/></label>
            </div>
            <div className={styles.modalActions}><button className={styles.cancelButton} onClick={() => setShowForm(false)}>Batal</button><button className={styles.primaryButton} onClick={tambahPost}><Plus size={16}/> Simpan konten</button></div>
          </section>
        </div>
      )}
    </main>
  );
}
