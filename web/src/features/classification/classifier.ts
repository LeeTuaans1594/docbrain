/**
 * F17 / ML04: Automatic Academic Domain Classification & Out-of-Domain Isolation.
 * Automatically identifies the academic field (Lĩnh vực học thuật) of uploaded documents
 * to link knowledge across same-field materials during Q&A while isolating out-of-domain/random files.
 */

export type DocumentCategory = "toan" | "cntt" | "kinh-te" | "khoa-hoc" | "xa-hoi" | "khac";

export interface DocumentClassification {
  category: DocumentCategory;
  confidence: number;
  isNoise: boolean;
  matchedTerms: string[];
  reason: string;
  manualOverride?: boolean;
  classifiedAt: string;
}

export interface CategoryMeta {
  id: DocumentCategory;
  label: string;
  shortLabel: string;
  icon: string;
  description: string;
  badgeClass: string;
  allowCrossRag: boolean;
}

export const DOCUMENT_CATEGORIES: CategoryMeta[] = [
  {
    id: "cntt",
    label: "Công nghệ thông tin & Dữ liệu",
    shortLabel: "CNTT & Dữ liệu",
    icon: "💻",
    description: "Lập trình, kỹ thuật phần mềm, cơ sở dữ liệu, hệ thống thông tin, mạng máy tính, học máy",
    badgeClass:
      "border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-800/60 dark:bg-blue-950/60 dark:text-blue-300",
    allowCrossRag: true,
  },
  {
    id: "toan",
    label: "Toán học & Thống kê",
    shortLabel: "Toán & Thống kê",
    icon: "📐",
    description: "Giải tích, đại số tuyến tính, xác suất thống kê, phương trình vi phân, tối ưu hóa",
    badgeClass:
      "border-indigo-200 bg-indigo-50 text-indigo-800 dark:border-indigo-800/60 dark:bg-indigo-950/60 dark:text-indigo-300",
    allowCrossRag: true,
  },
  {
    id: "kinh-te",
    label: "Kinh tế & Quản trị",
    shortLabel: "Kinh tế & Quản trị",
    icon: "📈",
    description: "Kinh tế vi mô, kinh tế vĩ mô, tài chính doanh nghiệp, kế toán, quản trị kinh doanh, thương mại",
    badgeClass:
      "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/60 dark:text-emerald-300",
    allowCrossRag: true,
  },
  {
    id: "khoa-hoc",
    label: "Khoa học Tự nhiên & Kỹ thuật",
    shortLabel: "Khoa học tự nhiên",
    icon: "🔬",
    description: "Vật lý, hóa học, sinh học phân tử, y sinh, kỹ thuật điện tử, cơ khí, môi trường",
    badgeClass:
      "border-cyan-200 bg-cyan-50 text-cyan-800 dark:border-cyan-800/60 dark:bg-cyan-950/60 dark:text-cyan-300",
    allowCrossRag: true,
  },
  {
    id: "xa-hoi",
    label: "Khoa học Xã hội & Pháp luật",
    shortLabel: "Xã hội & Luật",
    icon: "⚖️",
    description: "Pháp luật, lịch sử, triết học, văn học, tâm lý học, xã hội học, ngôn ngữ học",
    badgeClass:
      "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/60 dark:text-amber-300",
    allowCrossRag: true,
  },
  {
    id: "khac",
    label: "Ngoài chuyên ngành",
    shortLabel: "Ngoài chuyên ngành",
    icon: "🗂️",
    description: "Văn bản tự do, ghi chú rời rạc hoặc ngoài các lĩnh vực học thuật — tra cứu độc lập, không gộp chung",
    badgeClass:
      "border-slate-300 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300",
    allowCrossRag: false,
  },
];

export const CATEGORY_MAP: Record<DocumentCategory, CategoryMeta> = Object.fromEntries(
  DOCUMENT_CATEGORIES.map((c) => [c.id, c]),
) as Record<DocumentCategory, CategoryMeta>;

export const CATEGORY_META = CATEGORY_MAP;
export type ClassificationArtifact = DocumentClassification;
export const DOCUMENT_CATEGORY_IDS: DocumentCategory[] = DOCUMENT_CATEGORIES.map((c) => c.id);

function fold(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d");
}

const DOMAIN_LEXICONS: Record<Exclude<DocumentCategory, "khac">, { phrase: string; display: string; weight: number }[]> =
  {
    cntt: [
      { phrase: "hoc may", display: "học máy", weight: 3 },
      { phrase: "machine learning", display: "machine learning", weight: 3 },
      { phrase: "deep learning", display: "deep learning", weight: 3 },
      { phrase: "tri tue nhan tao", display: "trí tuệ nhân tạo", weight: 3 },
      { phrase: "artificial intelligence", display: "artificial intelligence", weight: 3 },
      { phrase: "thuat toan", display: "thuật toán", weight: 2.5 },
      { phrase: "algorithm", display: "algorithm", weight: 2.5 },
      { phrase: "kien truc he thong", display: "kiến trúc hệ thống", weight: 3 },
      { phrase: "system architecture", display: "system architecture", weight: 2.8 },
      { phrase: "co so du lieu", display: "cơ sở dữ liệu", weight: 2.5 },
      { phrase: "database", display: "database", weight: 2 },
      { phrase: "lap trinh", display: "lập trình", weight: 2.5 },
      { phrase: "programming", display: "programming", weight: 2.4 },
      { phrase: "software engineering", display: "software engineering", weight: 2.8 },
      { phrase: "phan mem", display: "phần mềm", weight: 2 },
      { phrase: "vector", display: "vector", weight: 2 },
      { phrase: "embedding", display: "embedding", weight: 2.5 },
      { phrase: "rag", display: "RAG", weight: 2.5 },
      { phrase: "transformer", display: "Transformer", weight: 2.5 },
      { phrase: "neural", display: "mạng nơ-ron", weight: 2.5 },
      { phrase: "mang no-ron", display: "mạng nơ-ron", weight: 2.5 },
      { phrase: "distributed system", display: "distributed system", weight: 2.5 },
      { phrase: "he phan tan", display: "hệ phân tán", weight: 2.5 },
      { phrase: "mang may tinh", display: "mạng máy tính", weight: 2.5 },
      { phrase: "computer network", display: "computer network", weight: 2.5 },
      { phrase: "api", display: "API", weight: 1.8 },
      { phrase: "server", display: "server", weight: 1.8 },
      { phrase: "frontend", display: "frontend", weight: 2 },
      { phrase: "backend", display: "backend", weight: 2 },
      { phrase: "du lieu", display: "dữ liệu", weight: 1.5 },
      { phrase: "mo hinh", display: "mô hình", weight: 1.5 },
    ],
    toan: [
      { phrase: "toan hoc", display: "toán học", weight: 3 },
      { phrase: "mathematics", display: "mathematics", weight: 3 },
      { phrase: "giai tich", display: "giải tích", weight: 3.2 },
      { phrase: "calculus", display: "calculus", weight: 3 },
      { phrase: "dai so tuyen tinh", display: "đại số tuyến tính", weight: 3.2 },
      { phrase: "linear algebra", display: "linear algebra", weight: 3 },
      { phrase: "ma tran", display: "ma trận", weight: 2.8 },
      { phrase: "matrix", display: "matrix", weight: 2.5 },
      { phrase: "dao ham", display: "đạo hàm", weight: 2.8 },
      { phrase: "derivative", display: "derivative", weight: 2.5 },
      { phrase: "tich phan", display: "tích phân", weight: 2.8 },
      { phrase: "integral", display: "integral", weight: 2.5 },
      { phrase: "xac suat", display: "xác suất", weight: 2.8 },
      { phrase: "probability", display: "probability", weight: 2.5 },
      { phrase: "thong ke", display: "thống kê", weight: 2.5 },
      { phrase: "statistics", display: "statistics", weight: 2.5 },
      { phrase: "phuong trinh", display: "phương trình", weight: 2.2 },
      { phrase: "differential equation", display: "differential equation", weight: 2.8 },
      { phrase: "dinh ly", display: "định lý", weight: 2.5 },
      { phrase: "theorem", display: "theorem", weight: 2.5 },
      { phrase: "eigenvalue", display: "eigenvalue", weight: 2.8 },
      { phrase: "chung minh", display: "chứng minh", weight: 2 },
      { phrase: "ham so", display: "hàm số", weight: 2.5 },
      { phrase: "tri rieng", display: "trị riêng", weight: 2.8 },
      { phrase: "khong gian vecto", display: "không gian vectơ", weight: 2.8 },
      { phrase: "newton-leibniz", display: "Newton-Leibniz", weight: 3 },
    ],
    "kinh-te": [
      { phrase: "kinh te", display: "kinh tế", weight: 3 },
      { phrase: "kinh te vi mo", display: "kinh tế vi mô", weight: 3.2 },
      { phrase: "microeconomics", display: "microeconomics", weight: 3 },
      { phrase: "macroeconomics", display: "macroeconomics", weight: 3 },
      { phrase: "economics", display: "economics", weight: 3 },
      { phrase: "tai chinh", display: "tài chính", weight: 2.8 },
      { phrase: "finance", display: "finance", weight: 2.8 },
      { phrase: "ke toan", display: "kế toán", weight: 2.8 },
      { phrase: "accounting", display: "accounting", weight: 2.6 },
      { phrase: "quan tri kinh doanh", display: "quản trị kinh doanh", weight: 3 },
      { phrase: "business administration", display: "business administration", weight: 2.8 },
      { phrase: "marketing", display: "marketing", weight: 2.5 },
      { phrase: "thi truong", display: "thị trường", weight: 2.2 },
      { phrase: "doanh nghiep", display: "doanh nghiệp", weight: 2.2 },
      { phrase: "lam phat", display: "lạm phát", weight: 2.8 },
      { phrase: "inflation", display: "inflation", weight: 2.6 },
      { phrase: "monetary policy", display: "monetary policy", weight: 2.8 },
      { phrase: "supply and demand", display: "supply and demand", weight: 2.8 },
      { phrase: "gdp", display: "GDP", weight: 2.8 },
      { phrase: "cung cau", display: "cung cầu", weight: 2.8 },
      { phrase: "lai suat", display: "lãi suất", weight: 2.5 },
      { phrase: "interest rate", display: "interest rate", weight: 2.4 },
      { phrase: "loi nhuan", display: "lợi nhuận", weight: 2.2 },
      { phrase: "dau tu", display: "đầu tư", weight: 2 },
    ],
    "khoa-hoc": [
      { phrase: "vat ly", display: "vật lý", weight: 3 },
      { phrase: "physics", display: "physics", weight: 3 },
      { phrase: "hoa hoc", display: "hóa học", weight: 3 },
      { phrase: "chemistry", display: "chemistry", weight: 3 },
      { phrase: "sinh hoc", display: "sinh học", weight: 3 },
      { phrase: "biology", display: "biology", weight: 3 },
      { phrase: "phan ung hoa hoc", display: "phản ứng hóa học", weight: 3 },
      { phrase: "chemical reaction", display: "chemical reaction", weight: 2.8 },
      { phrase: "te bao", display: "tế bào", weight: 2.5 },
      { phrase: "molecular", display: "phân tử", weight: 2.5 },
      { phrase: "di truyen", display: "di truyền", weight: 2.5 },
      { phrase: "genetics", display: "genetics", weight: 2.6 },
      { phrase: "nhiet dong luc", display: "nhiệt động lực", weight: 2.8 },
      { phrase: "thermodynamics", display: "thermodynamics", weight: 2.8 },
      { phrase: "quantum", display: "lượng tử", weight: 2.5 },
      { phrase: "dien tu", display: "điện tử", weight: 2.2 },
      { phrase: "co hoc", display: "cơ học", weight: 2.2 },
      { phrase: "quang hop", display: "quang hợp", weight: 2.5 },
      { phrase: "photosynthesis", display: "photosynthesis", weight: 2.6 },
    ],
    "xa-hoi": [
      { phrase: "phap luat", display: "pháp luật", weight: 3 },
      { phrase: "constitutional law", display: "constitutional law", weight: 3 },
      { phrase: "civil law", display: "civil law", weight: 2.8 },
      { phrase: "hien phap", display: "hiến pháp", weight: 3 },
      { phrase: "lich su", display: "lịch sử", weight: 2.8 },
      { phrase: "triet hoc", display: "triết học", weight: 2.8 },
      { phrase: "philosophy", display: "philosophy", weight: 2.6 },
      { phrase: "van hoc", display: "văn học", weight: 2.8 },
      { phrase: "tam ly hoc", display: "tâm lý học", weight: 2.8 },
      { phrase: "psychology", display: "psychology", weight: 2.6 },
      { phrase: "ngon ngu hoc", display: "ngôn ngữ học", weight: 2.8 },
      { phrase: "linguistics", display: "linguistics", weight: 2.6 },
      { phrase: "xa hoi hoc", display: "xã hội học", weight: 2.8 },
      { phrase: "sociology", display: "sociology", weight: 2.6 },
      { phrase: "giao duc", display: "giáo dục", weight: 2 },
      { phrase: "bo luat", display: "bộ luật", weight: 2.8 },
      { phrase: "quyen dan su", display: "quyền dân sự", weight: 2.8 },
      { phrase: "to tung", display: "tố tụng", weight: 2.6 },
    ],
  };

const NOISE_PATTERNS =
  /\b(asdf|qwerty|haha|hihi|hehe|lol|spam|test123|bla bla|xam xi|tam bay|linh tinh|di cho|mua rau|thuc don|cong thuc nau|tra sua)\b/i;
const REPEATED_CHAR_RE = /(.)\1{6,}/;

/**
 * Automatically classify a document into its academic field (`Lĩnh vực học thuật`) based on title and content.
 */
export function classifyDocumentText(title: string, fullText: string): DocumentClassification {
  const now = new Date().toISOString();
  const cleanTitle = title.replace(/\.(pdf|docx)$/i, "").trim();
  const combined = `${cleanTitle}\n${fullText}`;
  const foldedTitle = fold(cleanTitle);
  const foldedBody = fold(fullText.slice(0, 25_000));

  const words = foldedBody.match(/[\p{L}\p{N}]+/gu) ?? [];
  const uniqueWords = new Set(words);

  const hasExplicitNoise = NOISE_PATTERNS.test(fold(combined)) || REPEATED_CHAR_RE.test(foldedBody);
  const isTooShort = words.length < 10 || uniqueWords.size < 6;

  const scores: Record<Exclude<DocumentCategory, "khac">, number> = {
    cntt: 0,
    toan: 0,
    "kinh-te": 0,
    "khoa-hoc": 0,
    "xa-hoi": 0,
  };
  const matchedByCat: Record<Exclude<DocumentCategory, "khac">, string[]> = {
    cntt: [],
    toan: [],
    "kinh-te": [],
    "khoa-hoc": [],
    "xa-hoi": [],
  };

  for (const [cat, entries] of Object.entries(DOMAIN_LEXICONS) as [
    Exclude<DocumentCategory, "khac">,
    typeof DOMAIN_LEXICONS.cntt,
  ][]) {
    for (const item of entries) {
      const inTitle = foldedTitle.includes(item.phrase);
      const bodyMatches = foldedBody.split(item.phrase).length - 1;
      if (inTitle || bodyMatches > 0) {
        const pts = (inTitle ? item.weight * 2.5 : 0) + Math.min(bodyMatches, 6) * item.weight;
        scores[cat] += pts;
        if (matchedByCat[cat].length < 5) {
          matchedByCat[cat].push(item.display);
        }
      }
    }
  }

  const ranked = (Object.entries(scores) as [Exclude<DocumentCategory, "khac">, number][]).sort(
    (a, b) => b[1] - a[1],
  );
  const [bestCat, bestScore] = ranked[0];
  const secondScore = ranked[1]?.[1] ?? 0;

  if ((hasExplicitNoise && bestScore < 8) || (isTooShort && bestScore < 4) || bestScore < 2.2) {
    return {
      category: "khac",
      confidence: hasExplicitNoise ? 0.94 : 0.82,
      isNoise: true,
      matchedTerms: [],
      reason:
        "Văn bản tự do hoặc không thuộc các lĩnh vực học thuật chuyên ngành — hệ thống tra cứu độc lập để tránh nhiễu.",
      classifiedAt: now,
    };
  }

  const margin = (bestScore - secondScore) / (bestScore + secondScore + 4);
  const confidence = Math.min(0.98, Math.max(0.68, Math.round((0.72 + margin * 0.26) * 100) / 100));
  const terms = matchedByCat[bestCat];
  const meta = CATEGORY_MAP[bestCat];

  return {
    category: bestCat,
    confidence,
    isNoise: false,
    matchedTerms: terms,
    reason: `Lĩnh vực: ${meta.label} (${Math.round(confidence * 100)}%) — từ khóa chuyên ngành: ${terms.slice(0, 4).join(", ")}.`,
    classifiedAt: now,
  };
}
