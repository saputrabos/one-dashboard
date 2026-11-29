"use client";

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent, type PointerEvent } from "react";
import Image from "next/image";
import {
  AlertCircle,
  Check,
  Crop,
  ImagePlus,
  LoaderCircle,
  ScanSearch,
  Sparkles,
  Trash2,
  UserRound,
  X,
} from "lucide-react";
import DashboardShell from "../dashboard-shell";
import styles from "./profile-analyzer.module.css";

type AnalysisResult = {
  score: number;
  bioAnalysis: string;
  profilePhotoAnalysis: string;
  usernameSuggestions: string[];
  optimizations: string[];
};

const MAX_SOURCE_PHOTO_SIZE = 12 * 1024 * 1024;
const MAX_ANALYSIS_PHOTO_SIZE = 900 * 1024;
const CROP_OUTPUT_SIZE = 512;

type CropOffset = { x: number; y: number };
type DragStart = CropOffset & { pointerX: number; pointerY: number; pointerId: number };

export default function ProfileAnalyzerPage() {
  const [displayName, setDisplayName] = useState("");
  const [username, setUsername] = useState("");
  const [niche, setNiche] = useState("");
  const [bio, setBio] = useState("");
  const [website, setWebsite] = useState("");
  const [photo, setPhoto] = useState("");
  const [photoName, setPhotoName] = useState("");
  const [pendingPhotoSrc, setPendingPhotoSrc] = useState("");
  const [pendingPhotoName, setPendingPhotoName] = useState("");
  const [sourceImageSize, setSourceImageSize] = useState<{ width: number; height: number } | null>(null);
  const [cropViewportSize, setCropViewportSize] = useState(320);
  const [cropZoom, setCropZoom] = useState(1);
  const [cropOffset, setCropOffset] = useState<CropOffset>({ x: 0, y: 0 });
  const [cropError, setCropError] = useState("");
  const [savingCrop, setSavingCrop] = useState(false);
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const pendingPhotoUrl = useRef<string | null>(null);
  const cropImageRef = useRef<HTMLImageElement>(null);
  const cropViewportRef = useRef<HTMLDivElement>(null);
  const dragStart = useRef<DragStart | null>(null);

  useEffect(() => {
    return () => {
      if (pendingPhotoUrl.current) URL.revokeObjectURL(pendingPhotoUrl.current);
    };
  }, []);

  useEffect(() => {
    if (!pendingPhotoSrc) return;

    function updateViewportSize() {
      const width = cropViewportRef.current?.getBoundingClientRect().width;
      if (width) setCropViewportSize(width);
    }

    updateViewportSize();
    window.addEventListener("resize", updateViewportSize);
    return () => window.removeEventListener("resize", updateViewportSize);
  }, [pendingPhotoSrc]);

  function closeCropper() {
    if (pendingPhotoUrl.current) {
      URL.revokeObjectURL(pendingPhotoUrl.current);
      pendingPhotoUrl.current = null;
    }
    setPendingPhotoSrc("");
    setSourceImageSize(null);
    setCropError("");
    dragStart.current = null;
  }

  function clampCropOffset(offset: CropOffset, zoom = cropZoom): CropOffset {
    if (!sourceImageSize) return { x: 0, y: 0 };
    const baseScale = cropViewportSize / Math.min(sourceImageSize.width, sourceImageSize.height);
    const maxX = Math.max(0, (sourceImageSize.width * baseScale * zoom - cropViewportSize) / 2);
    const maxY = Math.max(0, (sourceImageSize.height * baseScale * zoom - cropViewportSize) / 2);

    return {
      x: Math.max(-maxX, Math.min(maxX, offset.x)),
      y: Math.max(-maxY, Math.min(maxY, offset.y)),
    };
  }

  async function handlePhotoChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError("Gunakan foto JPG, PNG, atau WebP.");
      return;
    }
    if (file.size > MAX_SOURCE_PHOTO_SIZE) {
      setError("Ukuran foto maksimal 12 MB.");
      return;
    }

    if (pendingPhotoUrl.current) URL.revokeObjectURL(pendingPhotoUrl.current);
    const objectUrl = URL.createObjectURL(file);
    pendingPhotoUrl.current = objectUrl;
    setPendingPhotoSrc(objectUrl);
    setPendingPhotoName(file.name);
    setSourceImageSize(null);
    setCropZoom(1);
    setCropOffset({ x: 0, y: 0 });
    setCropError("");
    setError("");
  }

  function handleCropPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (!sourceImageSize) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragStart.current = {
      pointerId: event.pointerId,
      pointerX: event.clientX,
      pointerY: event.clientY,
      ...cropOffset,
    };
  }

  function handleCropPointerMove(event: PointerEvent<HTMLDivElement>) {
    const start = dragStart.current;
    if (!start || start.pointerId !== event.pointerId) return;

    setCropOffset(
      clampCropOffset({
        x: start.x + event.clientX - start.pointerX,
        y: start.y + event.clientY - start.pointerY,
      }),
    );
  }

  async function saveCroppedPhoto() {
    const image = cropImageRef.current;
    const viewport = cropViewportRef.current;
    if (!image || !sourceImageSize || !viewport) return;

    setSavingCrop(true);
    setCropError("");

    try {
      const scale =
        (cropViewportSize / Math.min(sourceImageSize.width, sourceImageSize.height)) * cropZoom;
      const sourceCropSize = cropViewportSize / scale;
      const centerX = sourceImageSize.width / 2 - cropOffset.x / scale;
      const centerY = sourceImageSize.height / 2 - cropOffset.y / scale;
      const left = Math.max(0, Math.min(sourceImageSize.width - sourceCropSize, centerX - sourceCropSize / 2));
      const top = Math.max(0, Math.min(sourceImageSize.height - sourceCropSize, centerY - sourceCropSize / 2));
      const canvas = document.createElement("canvas");
      canvas.width = CROP_OUTPUT_SIZE;
      canvas.height = CROP_OUTPUT_SIZE;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Foto tidak dapat dipangkas di browser ini.");

      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, CROP_OUTPUT_SIZE, CROP_OUTPUT_SIZE);
      context.drawImage(
        image,
        left,
        top,
        sourceCropSize,
        sourceCropSize,
        0,
        0,
        CROP_OUTPUT_SIZE,
        CROP_OUTPUT_SIZE,
      );

      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (value) => value ? resolve(value) : reject(new Error("Foto hasil pangkasan tidak dapat dibuat.")),
          "image/jpeg",
          0.88,
        );
      });
      if (blob.size > MAX_ANALYSIS_PHOTO_SIZE) {
        throw new Error("Foto hasil pangkasan terlalu besar. Coba pilih area yang lebih sederhana.");
      }

      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === "string") resolve(reader.result);
          else reject(new Error("Foto hasil pangkasan tidak dapat dibaca."));
        };
        reader.onerror = () => reject(new Error("Foto hasil pangkasan tidak dapat dibaca."));
        reader.readAsDataURL(blob);
      });

      setPhoto(dataUrl);
      setPhotoName(pendingPhotoName);
      closeCropper();
    } catch (cause) {
      setCropError(cause instanceof Error ? cause.message : "Foto tidak dapat dipangkas.");
    } finally {
      setSavingCrop(false);
    }
  }

  async function analyze(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setResult(null);
    setLoading(true);

    try {
      const response = await fetch("/api/profile-analyzer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName,
          username: username.replace(/^@/, ""),
          niche,
          bio,
          website,
          imageDataUrl: photo,
        }),
      });
      const data: unknown = await response.json();

      if (!response.ok) {
        const message =
          typeof data === "object" &&
          data !== null &&
          "error" in data &&
          typeof data.error === "string"
            ? data.error
            : "Analisis profil gagal.";
        throw new Error(message);
      }

      setResult(data as AnalysisResult);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Tidak dapat menghubungi AI.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <DashboardShell
      activePage="profile-analyzer"
      title="Profile Analyzer"
      description="Evaluasi bio, foto profil, dan peluang optimasi akun Instagram."
    >
      <main className={styles.page}>
        <div className={styles.intro}>
          <div className={styles.introIcon}><ScanSearch size={21} /></div>
          <div>
            <span className={styles.eyebrow}>INSTAGRAM PROFILE REVIEW</span>
            <h2>Jadikan profilmu lebih mudah diingat</h2>
            <p>Masukkan detail profil untuk mendapat evaluasi dan saran yang bisa langsung diterapkan.</p>
          </div>
        </div>

        <div className={styles.workspace}>
          <form className={styles.formPanel} onSubmit={analyze}>
            <div className={styles.panelHeading}>
              <div>
                <h3>Detail profil</h3>
                <p>Isi sesuai profil Instagram yang ingin dievaluasi.</p>
              </div>
              <span className={styles.step}>01 <i>/ 02</i></span>
            </div>

            <div className={styles.photoField}>
              <div className={styles.photoPreview}>
                {photo ? (
                  <Image src={photo} alt="Pratinjau foto profil" width={58} height={58} unoptimized />
                ) : <UserRound size={25} />}
              </div>
              <div className={styles.photoInfo}>
                <strong>Foto profil <span>Opsional</span></strong>
                <p>Geser dan pangkas foto sebelum digunakan (maks. 12 MB).</p>
                <label className={styles.uploadButton}>
                  <ImagePlus size={15} /> {photo ? "Ganti foto" : "Pilih foto"}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handlePhotoChange}
                  />
                </label>
                {photoName && (
                  <div className={styles.selectedPhoto}>
                    <span>{photoName}</span>
                    <button
                      type="button"
                      aria-label="Hapus foto profil"
                      onClick={() => {
                        setPhoto("");
                        setPhotoName("");
                        setError("");
                      }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div className={styles.fields}>
              <label>
                Nama profil <span>Opsional</span>
                <input
                  maxLength={64}
                  value={displayName}
                  onChange={(event) => setDisplayName(event.target.value)}
                  placeholder="Contoh: Naya | Skincare & Beauty"
                />
              </label>
              <label>
                Username saat ini <span>Opsional</span>
                <div className={styles.usernameInput}>
                  <span>@</span>
                  <input
                    maxLength={30}
                    value={username}
                    onChange={(event) => setUsername(event.target.value.replace(/^@/, ""))}
                    placeholder="usernamekamu"
                    autoCapitalize="none"
                  />
                </div>
              </label>
              <label>
                Bidang / niche <b>*</b>
                <input
                  required
                  maxLength={120}
                  value={niche}
                  onChange={(event) => setNiche(event.target.value)}
                  placeholder="Contoh: edukasi finansial untuk pekerja muda"
                />
              </label>
              <label>
                Bio Instagram <b>*</b>
                <textarea
                  required
                  maxLength={150}
                  rows={4}
                  value={bio}
                  onChange={(event) => setBio(event.target.value)}
                  placeholder={"Apa yang kamu bagikan?\nUntuk siapa?\nApa langkah berikutnya?"}
                />
                <small className={styles.characterCount}>{bio.length}/150 karakter</small>
              </label>
              <label>
                Website / tautan bio <span>Opsional</span>
                <input
                  maxLength={200}
                  value={website}
                  onChange={(event) => setWebsite(event.target.value)}
                  placeholder="namabisnis.com"
                />
              </label>
            </div>

            <div className={styles.privacyNote}>
              <AlertCircle size={15} />
              Info profil dan foto yang dipilih akan dikirim ke AI untuk dianalisis. Jangan sertakan data sensitif.
            </div>

            <button className={styles.analyzeButton} type="submit" disabled={loading}>
              {loading ? <LoaderCircle className={styles.spin} size={17} /> : <Sparkles size={17} />}
              {loading ? "Sedang menganalisis..." : "Analisis profil"}
            </button>
            {error && <p className={styles.error} role="alert">{error}</p>}
          </form>

          <section className={styles.resultPanel} aria-live="polite">
            {!result ? (
              <div className={styles.emptyState}>
                <div className={styles.emptyIcon}>{loading ? <LoaderCircle className={styles.spin} size={25} /> : <Sparkles size={25} />}</div>
                <h3>{loading ? "AI sedang meninjau profilmu" : "Hasil analisis akan muncul di sini"}</h3>
                <p>{loading ? "Kami sedang mengevaluasi bio dan detail profil yang kamu masukkan." : "Isi detail profil lalu pilih Analisis profil untuk memulai."}</p>
                <div className={styles.checkList}>
                  <span><Check size={14} /> Analisis bio</span>
                  <span><Check size={14} /> Saran username</span>
                  <span><Check size={14} /> Rekomendasi optimasi</span>
                  <span><Check size={14} /> Evaluasi foto profil</span>
                </div>
              </div>
            ) : (
              <div className={styles.results}>
                <div className={styles.resultHeader}>
                  <div>
                    <span className={styles.eyebrow}>HASIL EVALUASI</span>
                    <h3>Profil kamu, lebih optimal</h3>
                  </div>
                  <div className={styles.score}>
                    <strong>{result.score}</strong><span>/100</span>
                  </div>
                </div>
                <div className={styles.scoreTrack}><span style={{ width: `${result.score}%` }} /></div>

                <section className={styles.resultSection}>
                  <h4><span className={styles.sectionIcon}><Sparkles size={15} /></span> Analisis bio</h4>
                  <p>{result.bioAnalysis}</p>
                </section>
                <section className={styles.resultSection}>
                  <h4><span className={styles.sectionIcon}><UserRound size={15} /></span> Evaluasi foto profil</h4>
                  <p>{result.profilePhotoAnalysis}</p>
                </section>
                <section className={styles.resultSection}>
                  <h4><span className={styles.sectionIcon}><ScanSearch size={15} /></span> Ide username</h4>
                  <div className={styles.suggestions}>
                    {result.usernameSuggestions.map((suggestion, index) => (
                      <span key={`${suggestion}-${index}`}>@{suggestion.replace(/^@/, "")}</span>
                    ))}
                  </div>
                  <small>Ide ini belum dicek ketersediaannya di Instagram.</small>
                </section>
                <section className={styles.resultSection}>
                  <h4><span className={styles.sectionIcon}><Check size={15} /></span> Rekomendasi optimasi</h4>
                  <ol className={styles.optimizations}>
                    {result.optimizations.map((item, index) => <li key={`${item}-${index}`}>{item}</li>)}
                  </ol>
                </section>
              </div>
            )}
          </section>
        </div>
      </main>
      {pendingPhotoSrc && (
        <div className={styles.cropBackdrop}>
          <section
            className={styles.cropModal}
            role="dialog"
            aria-modal="true"
            aria-labelledby="crop-title"
          >
            <header className={styles.cropHeader}>
              <div>
                <h2 id="crop-title"><Crop size={17} /> Pangkas foto profil</h2>
                <p>Geser foto untuk mengatur posisinya, lalu sesuaikan zoom.</p>
              </div>
              <button type="button" onClick={closeCropper} aria-label="Tutup pemangkas foto" disabled={savingCrop}>
                <X size={19} />
              </button>
            </header>
            <div
              ref={cropViewportRef}
              className={styles.cropViewport}
              onPointerDown={handleCropPointerDown}
              onPointerMove={handleCropPointerMove}
              onPointerUp={() => { dragStart.current = null; }}
              onPointerCancel={() => { dragStart.current = null; }}
              aria-label="Area pangkas foto. Geser untuk mengatur posisi."
            >
              <Image
                ref={cropImageRef}
                className={sourceImageSize ? styles.cropImage : styles.cropImageHidden}
                src={pendingPhotoSrc}
                alt="Foto yang sedang dipangkas"
                width={sourceImageSize?.width ?? 1}
                height={sourceImageSize?.height ?? 1}
                unoptimized
                draggable={false}
                style={sourceImageSize ? {
                  width: `${sourceImageSize.width * (cropViewportSize / Math.min(sourceImageSize.width, sourceImageSize.height)) * cropZoom}px`,
                  height: `${sourceImageSize.height * (cropViewportSize / Math.min(sourceImageSize.width, sourceImageSize.height)) * cropZoom}px`,
                  transform: `translate(-50%, -50%) translate(${cropOffset.x}px, ${cropOffset.y}px)`,
                } : undefined}
                onLoad={(event) => {
                  const image = event.currentTarget;
                  setSourceImageSize({ width: image.naturalWidth, height: image.naturalHeight });
                  const width = cropViewportRef.current?.getBoundingClientRect().width;
                  if (width) setCropViewportSize(width);
                }}
                onError={() => {
                  setError("Foto tidak dapat dibuka. Coba gunakan file gambar lain.");
                  closeCropper();
                }}
              />
              {!sourceImageSize && <LoaderCircle className={styles.cropLoading} size={24} />}
            </div>
            <label className={styles.zoomControl}>
              <span>Perbesar foto</span>
              <input
                type="range"
                min="1"
                max="3"
                step="0.01"
                value={cropZoom}
                disabled={!sourceImageSize || savingCrop}
                onChange={(event) => {
                  const zoom = Number(event.target.value);
                  setCropZoom(zoom);
                  setCropOffset((current) => clampCropOffset(current, zoom));
                }}
              />
              <span>{cropZoom.toFixed(1)}×</span>
            </label>
            {cropError && <p className={styles.cropError} role="alert">{cropError}</p>}
            <footer className={styles.cropActions}>
              <button type="button" className={styles.cancelCrop} onClick={closeCropper} disabled={savingCrop}>
                Batal
              </button>
              <button
                type="button"
                className={styles.confirmCrop}
                onClick={saveCroppedPhoto}
                disabled={!sourceImageSize || savingCrop}
              >
                {savingCrop ? <LoaderCircle className={styles.spin} size={15} /> : <Check size={15} />}
                {savingCrop ? "Memproses..." : "Gunakan foto"}
              </button>
            </footer>
          </section>
        </div>
      )}
    </DashboardShell>
  );
}
