/**
 * F17 / ML04: Open-Domain Automatic Document Classification & Unclassifiable/Noise Isolation (`Khác`).
 *
 * Design principles:
 * 1. NO hardcoded default category list in the UI — filter tags are derived 100% dynamically
 *    from the actual documents present in the user's library.
 * 2. Any valid real-world document (whether foundational academic subjects or any market domain
 *    like Gym/Fitness, Chess, Culinary, Medicine, Photography, Languages, etc.) is automatically
 *    classified into its true domain (`category` slug + `label` + `shortLabel` + `icon`) via
 *    semantic domain analysis + title-body topical coherence + Gemini LLM open-domain inference.
 * 3. Documents that are invalid, gibberish, incoherent, or unclassifiable on the market
 *    are strictly isolated into `category: "khac"` (`Khác`, `isNoise: true`).
 */

import mlWeights from "./ml-weights.json";

export type DocumentCategory = string;

export interface DocumentClassification {
  category: DocumentCategory;
  label?: string;
  shortLabel?: string;
  icon?: string;
  searchAliases?: string;
  confidence: number;
  isNoise: boolean;
  matchedTerms: string[];
  reason: string;
  manualOverride?: boolean;
  classifiedAt: string;
}

export type ClassificationArtifact = DocumentClassification;

export interface ResolvedCategoryMeta {
  id: string;
  label: string;
  shortLabel: string;
  icon: string;
  searchAliases: string;
  allowCrossRag: boolean;
}

interface DomainSignature {
  id: string;
  label: string;
  shortLabel: string;
  icon: string;
  searchAliases: string;
  terms: { phrase: string; display: string; weight: number }[];
}

const FALLBACK_KHAC_META: ResolvedCategoryMeta = {
  id: "khac",
  label: "Khác / Không xác định",
  shortLabel: "Khác",
  icon: "🗂️",
  searchAliases: "khac other noise ngoai chuyen nganh chua phan loai",
  allowCrossRag: false,
};

/**
 * Core academic domain signatures for fast offline recognition of foundational university subjects.
 * All other real-world market domains are inferred dynamically via `inferOpenDomainTopic` and Gemini AI.
 */
const CORE_ACADEMIC_SIGNATURES: DomainSignature[] = [
  {
    id: "cntt",
    label: "Công nghệ thông tin & Dữ liệu",
    shortLabel: "CNTT & Dữ liệu",
    icon: "💻",
    searchAliases: "cntt it cs computer science ai ml data lap trinh phan mem co so du lieu",
    terms: [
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
  },
  {
    id: "toan",
    label: "Toán học & Thống kê",
    shortLabel: "Toán & Thống kê",
    icon: "📐",
    searchAliases: "toan math mathematics calculus algebra statistics giai tich dai so xac suat thong ke",
    terms: [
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
  },
  {
    id: "kinh-te",
    label: "Kinh tế & Quản trị",
    shortLabel: "Kinh tế & Quản trị",
    icon: "📈",
    searchAliases: "kinh te econ economics finance business accounting marketing tai chinh ke toan quan tri",
    terms: [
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
  },
  {
    id: "khoa-hoc",
    label: "Khoa học Tự nhiên & Kỹ thuật",
    shortLabel: "Khoa học tự nhiên",
    icon: "🔬",
    searchAliases: "khoa hoc science physics chemistry biology vat ly hoa hoc sinh hoc",
    terms: [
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
  },
  {
    id: "xa-hoi",
    label: "Khoa học Xã hội & Pháp luật",
    shortLabel: "Xã hội & Luật",
    icon: "⚖️",
    searchAliases: "xa hoi law legal history philosophy psychology luat phap luat lich su triet hoc",
    terms: [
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
      { phrase: "hop dong", display: "hợp đồng", weight: 2.8 },
      { phrase: "dieu khoan", display: "điều khoản", weight: 2.5 },
      { phrase: "nghia vu", display: "nghĩa vụ", weight: 2.2 },
      { phrase: "boi thuong", display: "bồi thường", weight: 2.4 },
      { phrase: "ben cho thue", display: "bên cho thuê", weight: 2.4 },
      { phrase: "contract", display: "contract", weight: 2.4 },
    ],
  },
  {
    id: "quoc-phong",
    label: "Giáo dục Quốc phòng & An ninh",
    shortLabel: "GDQP & An ninh",
    icon: "🛡️",
    searchAliases:
      "gdqp qpan qp10 qp11 qp12 quoc phong an ninh mang an toan giao thong luc luong vu trang vu khi vat lieu no",
    terms: [
      { phrase: "quoc phong", display: "quốc phòng", weight: 3.2 },
      { phrase: "an ninh quoc gia", display: "an ninh quốc gia", weight: 3.2 },
      { phrase: "an ninh mang", display: "an ninh mạng", weight: 3.0 },
      { phrase: "trat tu an toan giao thong", display: "trật tự an toàn giao thông", weight: 3.2 },
      { phrase: "an toan giao thong", display: "an toàn giao thông", weight: 2.8 },
      { phrase: "giao thong duong bo", display: "giao thông đường bộ", weight: 2.8 },
      { phrase: "luc luong vu trang", display: "lực lượng vũ trang", weight: 3.0 },
      { phrase: "vu khi", display: "vũ khí", weight: 2.5 },
      { phrase: "vat lieu no", display: "vật liệu nổ", weight: 2.8 },
      { phrase: "vi pham hanh chinh", display: "vi phạm hành chính", weight: 2.6 },
      { phrase: "trat tu an toan xa hoi", display: "trật tự an toàn xã hội", weight: 2.8 },
      { phrase: "chu quyen", display: "chủ quyền", weight: 2.4 },
      { phrase: "bien gioi", display: "biên giới", weight: 2.4 },
      { phrase: "qp10", display: "QP10", weight: 3.2 },
      { phrase: "qp11", display: "QP11", weight: 3.2 },
      { phrase: "qp12", display: "QP12", weight: 3.2 },
      { phrase: "gdqp", display: "GDQP", weight: 3.2 },
    ],
  },
  {
    id: "hanh-chinh",
    label: "Hướng dẫn & Quy trình Học vụ",
    shortLabel: "Hướng dẫn & Thủ tục",
    icon: "📋",
    searchAliases: "hanh chinh huong dan quy trinh thu tuc ho so bieu mau thong tin co so hoc vu sinh vien cap nhat",
    terms: [
      { phrase: "huong dan cap nhat", display: "hướng dẫn cập nhật", weight: 3.4 },
      { phrase: "thong tin co so", display: "thông tin cơ sở", weight: 3.2 },
      { phrase: "cong thong tin", display: "cổng thông tin", weight: 2.8 },
      { phrase: "cap nhat thong tin", display: "cập nhật thông tin", weight: 2.8 },
      { phrase: "thu tuc hanh chinh", display: "thủ tục hành chính", weight: 3.0 },
      { phrase: "ho so sinh vien", display: "hồ sơ sinh viên", weight: 3.0 },
      { phrase: "bieu mau", display: "biểu mẫu", weight: 2.5 },
      { phrase: "ke khai", display: "kê khai", weight: 2.5 },
      { phrase: "dang nhap he thong", display: "đăng nhập hệ thống", weight: 2.6 },
      { phrase: "phong dao tao", display: "phòng đào tạo", weight: 2.6 },
      { phrase: "cong tac sinh vien", display: "công tác sinh viên", weight: 2.8 },
    ],
  },
  {
    id: "ngoai-ngu",
    label: "Ngoại ngữ & Luyện thi Quốc tế (IELTS/TOEIC)",
    shortLabel: "Ngoại ngữ & IELTS/TOEIC",
    icon: "🌐",
    searchAliases: "ngoai ngu tieng anh english toeic ielts toefl vstep grammar vocabulary reading listening writing",
    terms: [
      { phrase: "toeic", display: "TOEIC", weight: 3.4 },
      { phrase: "ielts", display: "IELTS", weight: 3.4 },
      { phrase: "toefl", display: "TOEFL", weight: 3.2 },
      { phrase: "vstep", display: "VSTEP", weight: 3.2 },
      { phrase: "reading comprehension", display: "Reading Comprehension", weight: 3.0 },
      { phrase: "incomplete sentences", display: "Incomplete Sentences", weight: 3.0 },
      { phrase: "grammar", display: "Grammar", weight: 2.6 },
      { phrase: "vocabulary", display: "Vocabulary", weight: 2.6 },
      { phrase: "ngu phap tieng anh", display: "ngữ pháp tiếng Anh", weight: 3.0 },
      { phrase: "tu vung tieng anh", display: "từ vựng tiếng Anh", weight: 3.0 },
      { phrase: "phrasal verbs", display: "phrasal verbs", weight: 2.8 },
      { phrase: "menh de quan he", display: "mệnh đề quan hệ", weight: 2.6 },
      { phrase: "cau dieu kien", display: "câu điều kiện", weight: 2.5 },
    ],
  },
  {
    id: "y-duoc",
    label: "Y học, Dược lý & Khoa học Sức khỏe",
    shortLabel: "Y sinh & Sức khỏe",
    icon: "🩺",
    searchAliases: "y duoc y khoa duoc ly lam sang benh hoc dieu duong giai phau sinh ly medicine pharmacology clinical",
    terms: [
      { phrase: "duoc ly", display: "dược lý", weight: 3.2 },
      { phrase: "duoc dong hoc", display: "dược động học", weight: 3.2 },
      { phrase: "lam sang", display: "lâm sàng", weight: 2.8 },
      { phrase: "giai phau", display: "giải phẫu", weight: 2.8 },
      { phrase: "benh hoc", display: "bệnh học", weight: 3.0 },
      { phrase: "khang sinh", display: "kháng sinh", weight: 2.8 },
      { phrase: "mien dich", display: "miễn dịch", weight: 2.6 },
      { phrase: "huyet ap", display: "huyết áp", weight: 2.6 },
      { phrase: "chan doan", display: "chẩn đoán", weight: 2.5 },
      { phrase: "dieu duong", display: "điều dưỡng", weight: 2.8 },
      { phrase: "pharmacology", display: "pharmacology", weight: 3.0 },
      { phrase: "pathophysiology", display: "pathophysiology", weight: 3.0 },
      { phrase: "clinical medicine", display: "clinical medicine", weight: 3.0 },
    ],
  },
];

const SIGNATURE_BY_ID: Record<string, DomainSignature> = Object.fromEntries(
  CORE_ACADEMIC_SIGNATURES.map((s) => [s.id, s]),
);

function sanitizeIcon(raw?: string | null, fallback = "🏷️"): string {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  if (!trimmed || /[a-zA-Z0-9]{2,}/.test(trimmed)) return fallback;
  return trimmed;
}

/**
 * Resolves full display metadata (`label`, `shortLabel`, `icon`, `searchAliases`) for any
 * `DocumentClassification` object — whether it came from Gemini AI open-domain classification,
 * dynamic topic inference, or core academic signatures.
 */
export function resolveCategoryMeta(cls?: DocumentClassification | null): ResolvedCategoryMeta {
  if (!cls || !cls.category || cls.category === "khac" || cls.isNoise) {
    return {
      ...FALLBACK_KHAC_META,
      label: cls?.label ?? FALLBACK_KHAC_META.label,
      shortLabel: cls?.shortLabel ?? FALLBACK_KHAC_META.shortLabel,
      icon: sanitizeIcon(cls?.icon, FALLBACK_KHAC_META.icon),
    };
  }
  const known = SIGNATURE_BY_ID[cls.category];
  return {
    id: cls.category,
    label: cls.label ?? known?.label ?? cls.category,
    shortLabel: cls.shortLabel ?? known?.shortLabel ?? cls.label ?? cls.category,
    icon: sanitizeIcon(cls.icon, known?.icon ?? "🏷️"),
    searchAliases:
      cls.searchAliases ?? known?.searchAliases ?? `${cls.category} ${cls.shortLabel ?? ""} ${cls.label ?? ""}`,
    allowCrossRag: true,
  };
}

export function slugifyCategory(input: string): string {
  const s = input
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return s || "khac";
}

function fold(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d");
}

const NOISE_PATTERNS =
  /\b(asdf|qwerty|zxcvb|haha|hihi|hehe|test123|bla\s*bla|xam\s*xi|tam\s*bay)\b/i;
// Match repeated letters ("aaaaaaaa") as keyboard-mash noise, NEVER exam fill-in-the-blank dots (".......") or contract lines ("_______")!
const REPEATED_CHAR_RE = /([\p{L}])\1{6,}/u;

const GENERIC_TITLE_STOPWORDS = new Set([
  "giao",
  "trinh",
  "an",
  "tai",
  "lieu",
  "bai",
  "giang",
  "cam",
  "nang",
  "huong",
  "dan",
  "nhap",
  "mon",
  "co",
  "ban",
  "nang",
  "cao",
  "chuyen",
  "de",
  "tap",
  "luyen",
  "thi",
  "va",
  "cho",
  "nguoi",
  "moi",
  "bat",
  "dau",
  "tuan",
  "thang",
  "nam",
  "ngay",
  "buoi",
  "chuong",
  "muc",
  "phan",
  "file",
  "ghi",
  "chep",
  "chu",
  "tu",
  "do",
  "ngoai",
  "luong",
  "khong",
  "ro",
  "loai",
  "sai",
  "lech",
  "nhap",
  "thu",
  "test",
  "doc",
  "docx",
  "pdf",
]);

const INSTRUCTIONAL_MARKERS_RE =
  /\b(chuong\s+\d+|bai\s+\d+|muc\s+\d+|phan\s+\d+|de\s+cuong|trac\s+nghiem|cau\s+\d+|de\s+thi|huong\s+dan|quy\s+trinh|buoc\s+\d+|giao\s+trinh|giao\s+an|cam\s+nang|nguyen\s+ly|phuong\s+phap|ky\s+thuat|lich\s+tap|chien\s+thuat|ngu\s+phap|tu\s+vung|dinh\s+duong|chapter\s+\d+|section\s+\d+|question\s+\d+|handbook|curriculum|guide|worksheet)\b/i;

/**
 * Open-Domain Topic Inference:
 * For any valid document outside the 5 core university fields (e.g., a Gym workout plan,
 * an IELTS guide, a Chess manual, a Cooking handbook), checks whether:
 * 1. The document has genuine instructional/structured markers (`Chương`, `Bài`, `Giáo án`, `Cẩm nang`, `Nguyên lý`...), AND
 * 2. Key content words from the document's title actually recur inside the body text (Title-Body Topical Coherence).
 * If coherent, dynamically constructs a category slug & human-readable label for that topic.
 * Otherwise returns `null` so the document is isolated into `khac` (`Khác`).
 */
function inferOpenDomainTopic(
  cleanTitle: string,
  foldedTitle: string,
  foldedBody: string,
  fullText: string,
): DocumentClassification | null {
  if (!INSTRUCTIONAL_MARKERS_RE.test(`${foldedTitle}\n${foldedBody}`)) {
    return null;
  }

  const rawTitleWords = cleanTitle
    .replace(/[-_]+/g, " ")
    .split(/\s+/)
    .map((w) => w.replace(/[^\p{L}\p{N}.]/gu, ""))
    .filter(Boolean);

  const significantPairs: { display: string; folded: string }[] = [];
  for (const w of rawTitleWords) {
    const fw = fold(w);
    if (fw.length < 3 || /^\d+$/.test(fw) || GENERIC_TITLE_STOPWORDS.has(fw)) continue;
    significantPairs.push({ display: w, folded: fw });
  }

  if (significantPairs.length === 0) return null;

  // Verify that the title's subject terms actually appear in the body text (or are reinforced by body terms)
  const verifiedTerms = significantPairs.filter((p) => foldedBody.includes(p.folded));
  const bodyWords = foldedBody.match(/[\p{L}]{4,}/gu) ?? [];
  const freq = new Map<string, number>();
  for (const bw of bodyWords) {
    if (!GENERIC_TITLE_STOPWORDS.has(bw)) {
      freq.set(bw, (freq.get(bw) ?? 0) + 1);
    }
  }

  if (verifiedTerms.length === 0 && significantPairs.length < 2) {
    return null;
  }

  // Build a concise 1–3 word subject label from the verified/significant title terms
  const chosen = (verifiedTerms.length > 0 ? verifiedTerms : significantPairs).slice(0, 3);
  const topicName = chosen
    .map((c) => c.display.charAt(0).toUpperCase() + c.display.slice(1))
    .join(" ");

  const slug = slugifyCategory(chosen.map((c) => c.folded).join("-"));
  if (!slug || slug === "khac" || topicName.length < 2) return null;

  const aliases = [
    ...significantPairs.map((p) => p.folded),
    ...Array.from(freq.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map((e) => e[0]),
  ].join(" ");

  return {
    category: slug,
    label: topicName,
    shortLabel: topicName,
    icon: "🏷️",
    searchAliases: aliases,
    confidence: Math.min(0.92, 0.76 + Math.min(verifiedTerms.length, 3) * 0.05),
    isNoise: false,
    matchedTerms: chosen.map((c) => c.display),
    reason: `Lĩnh vực được tự động nhận diện từ cấu trúc & nội dung tài liệu: ${topicName} (${fullText.length > 0 ? "đã đối chiếu nội dung" : "theo tiêu đề"}).`,
    classifiedAt: new Date().toISOString(),
  };
}

const ML_TERM_INDEX: Map<string, number> = new Map(
  mlWeights.terms.map((t, idx) => [t, idx]),
);

/**
 * ML05: Executes exact mathematical inference using the trained L2-normalized Word TF-IDF +
 * Logistic Regression parameters (`ml-weights.json` trained on 1,200 samples in `ml/src/topic_classifier.py`).
 */
export function predictWithTrainedMlWeights(rawText: string): {
  category: string;
  probability: number;
  entropy: number;
  probabilities: Record<string, number>;
} {
  const folded = fold(rawText);
  const tokens = folded.match(/\b[a-z0-9]{2,}\b/g) ?? [];
  const tfCounts = new Map<number, number>();

  for (let i = 0; i < tokens.length; i++) {
    const uni = tokens[i]!;
    const uIdx = ML_TERM_INDEX.get(uni);
    if (uIdx !== undefined) tfCounts.set(uIdx, (tfCounts.get(uIdx) ?? 0) + 1);
    if (i + 1 < tokens.length) {
      const bi = `${uni} ${tokens[i + 1]!}`;
      const bIdx = ML_TERM_INDEX.get(bi);
      if (bIdx !== undefined) tfCounts.set(bIdx, (tfCounts.get(bIdx) ?? 0) + 1);
    }
  }

  // Sublinear TF-IDF: (1 + ln(tf)) * idf, followed by L2 normalization
  const sparseIdx: number[] = [];
  const sparseVal: number[] = [];
  let normSq = 0;
  for (const [featIdx, count] of tfCounts.entries()) {
    const idf = mlWeights.idf[featIdx] ?? 1;
    const val = (1 + Math.log(count)) * idf;
    sparseIdx.push(featIdx);
    sparseVal.push(val);
    normSq += val * val;
  }
  const norm = normSq > 0 ? Math.sqrt(normSq) : 1;

  const logits: number[] = mlWeights.classes.map((_, cIdx) => {
    const row = mlWeights.coef[cIdx]!;
    let dot = mlWeights.intercept[cIdx] ?? 0;
    for (let k = 0; k < sparseIdx.length; k++) {
      dot += (row[sparseIdx[k]!] ?? 0) * (sparseVal[k]! / norm);
    }
    return dot;
  });

  const maxLogit = Math.max(...logits);
  const exps = logits.map((z) => Math.exp(z - maxLogit));
  const sumExp = exps.reduce((a, b) => a + b, 0) || 1;
  const probs = exps.map((e) => e / sumExp);

  let bestIdx = 0;
  for (let i = 1; i < probs.length; i++) {
    if (probs[i]! > probs[bestIdx]!) bestIdx = i;
  }

  const probabilities = Object.fromEntries(
    mlWeights.classes.map((cls, i) => [cls, Math.round(probs[i]! * 10000) / 10000]),
  );
  const k = Math.max(probs.length, 2);
  let ent = 0;
  for (const p of probs) {
    if (p > 1e-12) ent -= p * Math.log(p);
  }
  const normalizedEntropy = Math.round((ent / Math.log(k)) * 10000) / 10000;

  return {
    category: mlWeights.classes[bestIdx] ?? "khac",
    probability: probabilities[mlWeights.classes[bestIdx]!] ?? 0,
    entropy: normalizedEntropy,
    probabilities,
  };
}

/**
 * Classifies a document into its domain if there is strong semantic, ML-weight, or structural evidence,
 * or isolates it into `khac` (`Khác`, `isNoise: true`) when it is invalid, gibberish, or unclassifiable.
 */
export function classifyDocumentText(title: string, fullText: string): DocumentClassification {
  const now = new Date().toISOString();
  const cleanTitle = title.replace(/\.(pdf|docx|pptx|md|txt)$/i, "").trim();
  const combined = `${cleanTitle}\n${fullText}`;
  const foldedTitle = fold(cleanTitle.replace(/[-_]+/g, " "));
  const foldedBody = fold(fullText.slice(0, 25_000));

  const words = foldedBody.match(/[\p{L}\p{N}]+/gu) ?? [];
  const uniqueWords = new Set(words);

  const rawNoiseHit = NOISE_PATTERNS.test(fold(combined)) || REPEATED_CHAR_RE.test(foldedBody);
  const isTooShort = words.length < 10 || uniqueWords.size < 6;

  // Evaluate trained mathematical ML model (`ml-weights.json`) alongside domain signatures
  const mlPred = predictWithTrainedMlWeights(`${foldedTitle} ${foldedBody}`);

  const scores: Record<string, number> = {};
  const matchedByCat: Record<string, string[]> = {};

  for (const sig of CORE_ACADEMIC_SIGNATURES) {
    // Seed with calibrated ML probability contribution when ML model is confident
    scores[sig.id] = (mlPred.probabilities[sig.id] ?? 0) >= 0.42 ? (mlPred.probabilities[sig.id] ?? 0) * 3.2 : 0;
    matchedByCat[sig.id] = [];
    for (const item of sig.terms) {
      const inTitle = foldedTitle.includes(item.phrase);
      const bodyMatches = foldedBody.split(item.phrase).length - 1;
      if (inTitle || bodyMatches > 0) {
        const pts = (inTitle ? item.weight * 2.5 : 0) + Math.min(bodyMatches, 6) * item.weight;
        scores[sig.id] += pts;
        if (matchedByCat[sig.id].length < 5) {
          matchedByCat[sig.id].push(item.display);
        }
      }
    }
  }

  const ranked = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  const [bestCat, bestScore] = ranked[0] ?? ["khac", 0];
  const secondScore = ranked[1]?.[1] ?? 0;
  // Never let a single colloquial token inside a long legitimate exam/textbook override strong domain evidence
  const hasExplicitNoise = rawNoiseHit && (words.length < 80 || bestScore < 8.0);

  if (!hasExplicitNoise && !isTooShort && bestScore >= 3.0) {
    const margin = (bestScore - secondScore) / (bestScore + secondScore + 4);
    const terms = matchedByCat[bestCat] ?? [];
    const sig = SIGNATURE_BY_ID[bestCat]!;
    // Evidence is "strong" only with several distinct domain terms (or ML agreement). A single repeated
    // generic word (e.g. "lịch sử" in a bodybuilding article) must not decide the field on its own.
    const mlAgrees = mlPred.category === bestCat && mlPred.probability >= 0.5;
    const strong = terms.length >= 3 || (terms.length >= 2 && mlAgrees);
    const confidence = strong
      ? Math.min(0.98, Math.max(0.72, Math.round((0.72 + margin * 0.26) * 100) / 100))
      : 0.6;

    return {
      category: sig.id,
      label: sig.label,
      shortLabel: sig.shortLabel,
      icon: sig.icon,
      searchAliases: sig.searchAliases,
      confidence,
      isNoise: false,
      matchedTerms: terms,
      reason: `Lĩnh vực: ${sig.label} (${Math.round(confidence * 100)}%) — từ khóa nhận diện: ${terms.slice(0, 4).join(", ")}.`,
      classifiedAt: now,
    };
  }

  // Open-Domain Inference for any valid structured market document outside the 5 university signatures
  if (!hasExplicitNoise && !isTooShort) {
    const openDomain = inferOpenDomainTopic(cleanTitle, foldedTitle, foldedBody, fullText);
    if (openDomain) {
      return openDomain;
    }
  }

  return {
    category: "khac",
    label: FALLBACK_KHAC_META.label,
    shortLabel: FALLBACK_KHAC_META.shortLabel,
    icon: FALLBACK_KHAC_META.icon,
    searchAliases: FALLBACK_KHAC_META.searchAliases,
    confidence: hasExplicitNoise ? 0.94 : 0.82,
    isNoise: true,
    matchedTerms: [],
    reason:
      "Tài liệu không khớp với lĩnh vực chuyên môn xác định hoặc chứa nội dung tự do/ngoài luồng — đặt vào mục Khác để tra cứu độc lập.",
    classifiedAt: now,
  };
}
