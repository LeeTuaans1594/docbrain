/**
 * F17 / ML04: Automatic Domain Classification, Dynamic Topic Labeling & Out-of-Domain Noise Isolation.
 * Automatically identifies the field (`Lĩnh vực`) of uploaded documents — covering academic subjects,
 * fitness/gym training plans, languages, healthcare, design, and dynamic topics — while isolating random noise.
 */

export type DocumentCategory =
  | "toan"
  | "cntt"
  | "kinh-te"
  | "khoa-hoc"
  | "xa-hoi"
  | "the-thao"
  | "y-sinh"
  | "ngoai-ngu"
  | "nghe-thuat"
  | "khac";

export interface DocumentClassification {
  category: DocumentCategory;
  confidence: number;
  isNoise: boolean;
  matchedTerms: string[];
  reason: string;
  customLabel?: string;
  customShortLabel?: string;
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
    description: "Vật lý, hóa học, sinh học phân tử, kỹ thuật điện tử, cơ khí, môi trường",
    badgeClass:
      "border-cyan-200 bg-cyan-50 text-cyan-800 dark:border-cyan-800/60 dark:bg-cyan-950/60 dark:text-cyan-300",
    allowCrossRag: true,
  },
  {
    id: "xa-hoi",
    label: "Khoa học Xã hội & Pháp luật",
    shortLabel: "Xã hội & Luật",
    icon: "⚖️",
    description: "Pháp luật, lịch sử, triết học, văn học, tâm lý học, xã hội học, giáo dục",
    badgeClass:
      "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/60 dark:text-amber-300",
    allowCrossRag: true,
  },
  {
    id: "the-thao",
    label: "Thể hình & Huấn luyện Thể chất",
    shortLabel: "Thể hình & Gym",
    icon: "🏋️",
    description: "Giáo án tập gym, thể hình, fitness, lịch tập hypertrophy, dinh dưỡng thể thao, cardio, vận động",
    badgeClass:
      "border-orange-200 bg-orange-50 text-orange-800 dark:border-orange-800/60 dark:bg-orange-950/60 dark:text-orange-300",
    allowCrossRag: true,
  },
  {
    id: "y-sinh",
    label: "Y dược & Chăm sóc Sức khỏe",
    shortLabel: "Y dược & Sức khỏe",
    icon: "🩺",
    description: "Y khoa, dược lý, giải phẫu học, bệnh học lâm sàng, điều dưỡng, chăm sóc sức khỏe",
    badgeClass:
      "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800/60 dark:bg-rose-950/60 dark:text-rose-300",
    allowCrossRag: true,
  },
  {
    id: "ngoai-ngu",
    label: "Ngoại ngữ & Luyện thi",
    shortLabel: "Ngoại ngữ",
    icon: "🌐",
    description: "Tiếng Anh, IELTS, TOEIC, HSK, JLPT, ngữ pháp, từ vựng, dịch thuật và giao tiếp quốc tế",
    badgeClass:
      "border-violet-200 bg-violet-50 text-violet-800 dark:border-violet-800/60 dark:bg-violet-950/60 dark:text-violet-300",
    allowCrossRag: true,
  },
  {
    id: "nghe-thuat",
    label: "Thiết kế, Kiến trúc & Nghệ thuật",
    shortLabel: "Thiết kế & Nghệ thuật",
    icon: "🎨",
    description: "Thiết kế đồ họa, UI/UX, kiến trúc, mỹ thuật, nhiếp ảnh, âm nhạc, sáng tạo nội dung",
    badgeClass:
      "border-pink-200 bg-pink-50 text-pink-800 dark:border-pink-800/60 dark:bg-pink-950/60 dark:text-pink-300",
    allowCrossRag: true,
  },
  {
    id: "khac",
    label: "Ngoài chuyên ngành",
    shortLabel: "Ngoài chuyên ngành",
    icon: "🗂️",
    description: "Văn bản tự do, chuyên đề riêng hoặc ghi chú rời rạc — tra cứu độc lập theo từng bài",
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
    "the-thao": [
      { phrase: "gym", display: "gym", weight: 3.2 },
      { phrase: "the hinh", display: "thể hình", weight: 3.2 },
      { phrase: "giao an tap", display: "giáo án tập", weight: 3.2 },
      { phrase: "lich tap", display: "lịch tập", weight: 3 },
      { phrase: "fitness", display: "fitness", weight: 3 },
      { phrase: "workout", display: "workout", weight: 3 },
      { phrase: "hypertrophy", display: "hypertrophy", weight: 3.2 },
      { phrase: "push pull legs", display: "Push Pull Legs", weight: 3.2 },
      { phrase: "upper lower", display: "Upper Lower", weight: 2.8 },
      { phrase: "squat", display: "squat", weight: 2.8 },
      { phrase: "deadlift", display: "deadlift", weight: 2.8 },
      { phrase: "bench press", display: "bench press", weight: 2.8 },
      { phrase: "cardio", display: "cardio", weight: 2.6 },
      { phrase: "co bap", display: "cơ bắp", weight: 2.6 },
      { phrase: "tang co", display: "tăng cơ", weight: 2.8 },
      { phrase: "giam mo", display: "giảm mỡ", weight: 2.8 },
      { phrase: "dinh duong the hinh", display: "dinh dưỡng thể hình", weight: 3 },
      { phrase: "protein", display: "protein", weight: 2.4 },
      { phrase: "calo", display: "calo", weight: 2.2 },
      { phrase: "calories", display: "calories", weight: 2.2 },
      { phrase: "macro", display: "macro", weight: 2.2 },
      { phrase: "whey", display: "whey", weight: 2.5 },
      { phrase: "creatine", display: "creatine", weight: 2.5 },
      { phrase: "reps", display: "reps", weight: 2.4 },
      { phrase: "sets", display: "sets", weight: 2.2 },
      { phrase: "progressive overload", display: "progressive overload", weight: 3 },
      { phrase: "qua tai luy tien", display: "quá tải lũy tiến", weight: 3 },
      { phrase: "yoga", display: "yoga", weight: 2.8 },
      { phrase: "calisthenics", display: "calisthenics", weight: 3 },
    ],
    "y-sinh": [
      { phrase: "y khoa", display: "y khoa", weight: 3 },
      { phrase: "y hoc", display: "y học", weight: 3 },
      { phrase: "duoc ly", display: "dược lý", weight: 3 },
      { phrase: "duoc hoc", display: "dược học", weight: 3 },
      { phrase: "giai phau", display: "giải phẫu", weight: 3 },
      { phrase: "benh hoc", display: "bệnh học", weight: 3 },
      { phrase: "lam sang", display: "lâm sàng", weight: 2.8 },
      { phrase: "trieu chung", display: "triệu chứng", weight: 2.5 },
      { phrase: "chan doan benh", display: "chẩn đoán bệnh", weight: 3 },
      { phrase: "dieu tri", display: "điều trị", weight: 2.4 },
      { phrase: "khang sinh", display: "kháng sinh", weight: 2.8 },
      { phrase: "dieu duong", display: "điều dưỡng", weight: 2.8 },
      { phrase: "sinh ly benh", display: "sinh lý bệnh", weight: 3 },
      { phrase: "pharmacology", display: "pharmacology", weight: 3 },
      { phrase: "pathology", display: "pathology", weight: 3 },
      { phrase: "anatomy", display: "anatomy", weight: 3 },
      { phrase: "clinical", display: "clinical", weight: 2.6 },
    ],
    "ngoai-ngu": [
      { phrase: "ielts", display: "IELTS", weight: 3.2 },
      { phrase: "toeic", display: "TOEIC", weight: 3.2 },
      { phrase: "toefl", display: "TOEFL", weight: 3.2 },
      { phrase: "jlpt", display: "JLPT", weight: 3.2 },
      { phrase: "hsk", display: "HSK", weight: 3.2 },
      { phrase: "tieng anh", display: "tiếng Anh", weight: 2.8 },
      { phrase: "ngoai ngu", display: "ngoại ngữ", weight: 3 },
      { phrase: "ngu phap", display: "ngữ pháp", weight: 2.8 },
      { phrase: "tu vung", display: "từ vựng", weight: 2.8 },
      { phrase: "grammar", display: "grammar", weight: 2.8 },
      { phrase: "vocabulary", display: "vocabulary", weight: 2.8 },
      { phrase: "reading comprehension", display: "reading comprehension", weight: 2.8 },
      { phrase: "luyen nghe", display: "luyện nghe", weight: 2.6 },
      { phrase: "phat am", display: "phát âm", weight: 2.6 },
      { phrase: "pronunciation", display: "pronunciation", weight: 2.6 },
    ],
    "nghe-thuat": [
      { phrase: "thiet ke do hoa", display: "thiết kế đồ họa", weight: 3.2 },
      { phrase: "graphic design", display: "graphic design", weight: 3 },
      { phrase: "ui/ux", display: "UI/UX", weight: 2.8 },
      { phrase: "kien truc", display: "kiến trúc", weight: 2.4 },
      { phrase: "my thuat", display: "mỹ thuật", weight: 3 },
      { phrase: "nhiep anh", display: "nhiếp ảnh", weight: 3 },
      { phrase: "photography", display: "photography", weight: 2.8 },
      { phrase: "am nhac", display: "âm nhạc", weight: 2.8 },
      { phrase: "nhac ly", display: "nhạc lý", weight: 3 },
      { phrase: "dien anh", display: "điện ảnh", weight: 2.8 },
      { phrase: "bo cuc", display: "bố cục", weight: 2.2 },
      { phrase: "typography", display: "typography", weight: 2.6 },
    ],
  };

const NOISE_PATTERNS =
  /\b(asdf|qwerty|haha|hihi|hehe|lol|spam|test123|bla bla|xam xi|tam bay|linh tinh|di cho|mua rau|tra sua)\b/i;
const REPEATED_CHAR_RE = /(.)\1{6,}/;

/**
 * Extracts a clean dynamic subject label from the title of a structured document
 * when it belongs to a specialized field outside the 9 built-in domains.
 */
function extractDynamicTopicLabel(cleanTitle: string): string | null {
  const normalized = cleanTitle
    .replace(/[-_]+/g, " ")
    .replace(/\b(giao trinh|giao an|tai lieu|bai giang|cam nang|huong dan|nhap mon|co ban|nang cao|chuyen de)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  if (normalized.length < 3 || normalized.length > 36) return null;
  return normalized.charAt(0).toUpperCase() + normalized.slice(1);
}

/**
 * Automatically classify a document into its field (`Lĩnh vực`) based on title and content.
 */
export function classifyDocumentText(title: string, fullText: string): DocumentClassification {
  const now = new Date().toISOString();
  const cleanTitle = title.replace(/\.(pdf|docx)$/i, "").trim();
  const combined = `${cleanTitle}\n${fullText}`;
  const foldedTitle = fold(cleanTitle.replace(/[-_]+/g, " "));
  const foldedBody = fold(fullText.slice(0, 25_000));

  const words = foldedBody.match(/[\p{L}\p{N}]+/gu) ?? [];
  const uniqueWords = new Set(words);

  const hasExplicitNoise = NOISE_PATTERNS.test(fold(combined)) || REPEATED_CHAR_RE.test(foldedBody);
  const isTooShort = words.length < 10 || uniqueWords.size < 6;

  const domainKeys = Object.keys(DOMAIN_LEXICONS) as Exclude<DocumentCategory, "khac">[];
  const scores = Object.fromEntries(domainKeys.map((k) => [k, 0])) as Record<
    Exclude<DocumentCategory, "khac">,
    number
  >;
  const matchedByCat = Object.fromEntries(domainKeys.map((k) => [k, [] as string[]])) as Record<
    Exclude<DocumentCategory, "khac">,
    string[]
  >;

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
    // If the document is genuinely structured (not spam/gibberish and has real content), give it a dynamic topic label
    if (!hasExplicitNoise && !isTooShort && words.length >= 25) {
      const dynamicTopic = extractDynamicTopicLabel(cleanTitle);
      if (dynamicTopic) {
        return {
          category: "khac",
          confidence: 0.85,
          isNoise: false,
          matchedTerms: [dynamicTopic],
          customLabel: `Chuyên đề: ${dynamicTopic}`,
          customShortLabel: dynamicTopic,
          reason: `Chuyên đề riêng: ${dynamicTopic} — được nhận diện tự động từ cấu trúc tài liệu.`,
          classifiedAt: now,
        };
      }
    }

    return {
      category: "khac",
      confidence: hasExplicitNoise ? 0.94 : 0.82,
      isNoise: true,
      matchedTerms: [],
      reason:
        "Văn bản tự do hoặc không thuộc các lĩnh vực chuyên ngành — hệ thống tra cứu độc lập để tránh nhiễu.",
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
