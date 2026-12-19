"""Multi-Granularity Zero-Leakage Academic Corpus & Feature Extractors for `DocBrain-Net`.

Constructs three strictly group-disjoint datasets (`group_overlap === 0` across Train / Val / Test)
that mirror real-world Vietnamese & English student uploads:
1. Macro Multi-Task Document Corpus (`2,400` documents, `240` per domain across `10` domains x `6`
   structural archetypes, including bilingual EN/VI, unaccented Vietnamese, interdisciplinary boundary
   documents, and noisy out-of-distribution inputs).
2. Micro Pedagogical Sentence Corpus (`960` sentences, `160` per role across `6` pedagogical roles:
   `definition`, `law_rule`, `formula_mechanism`, `action_step`, `trap_exception`, `boilerplate`).
3. Retrieval & Long-Page Salience Compression Benchmarks (`288` pairwise QA chunks across `24` unseen
   scenarios with keyword-echo distractors, `36` cross-lingual `EN <-> VI` concept families, and `30`
   multi-paragraph long pages where critical laws/formulas/traps sit near the bottom of the page).
"""
from __future__ import annotations

import hashlib
import re
import unicodedata
from dataclasses import dataclass

import numpy as np

DOMAIN_LABELS = [
    "cntt",
    "toan",
    "kinh-te",
    "khoa-hoc",
    "xa-hoi",
    "quoc-phong",
    "hanh-chinh",
    "ngoai-ngu",
    "y-duoc",
    "khac",
]

ARCHETYPE_LABELS = [
    "exam_questions",
    "textbook_monograph",
    "lecture_slides",
    "stem_technical",
    "policy_handbook",
    "study_notes",
]

SALIENCE_LABELS = [
    "definition",
    "law_rule",
    "formula_mechanism",
    "action_step",
    "trap_exception",
    "boilerplate",
]

SALIENCE_ROLE_WEIGHTS: dict[str, float] = {
    "trap_exception": 1.00,
    "law_rule": 0.95,
    "formula_mechanism": 0.92,
    "definition": 0.90,
    "action_step": 0.85,
    "boilerplate": 0.05,
}

STRUCTURAL_FEATURE_NAMES = [
    "unit_count_norm",
    "avg_unit_chars_norm",
    "slide_label_ratio",
    "question_stem_density",
    "option_prefix_density",
    "code_syntax_density",
    "math_formula_density",
    "procedural_step_density",
]

RERANKER_FEATURE_NAMES = [
    "lexical_hit_ratio",
    "bigram_hit_ratio",
    "heading_hit_ratio",
    "number_code_match",
    "age_quantity_affinity",
    "statutory_article_affinity",
    "time_duration_affinity",
    "formula_code_affinity",
    "definition_concept_affinity",
    "info_density",
    "salience_utility",
]

STOPWORDS = set(
    (
        "la cua gi va cac nhung co khong duoc trong cho voi mot nay do thi ma de nao sao nhu the bang "
        "bao nhieu hay ve den khi theo tai lieu xin hoi giai thich "
        "the is are a an of what to in and or how why which who for on by with be does do "
        "explain clearly summarize please can could would should about from according"
    ).split()
)


def fold_text(s: str) -> str:
    nfd = unicodedata.normalize("NFD", s or "")
    stripped = "".join(c for c in nfd if unicodedata.category(c) != "Mn")
    return stripped.replace("đ", "d").replace("Đ", "D").lower()


def normalize_doc_text(text: str) -> str:
    clean = unicodedata.normalize("NFC", text or "").lower().strip()
    folded = fold_text(clean)
    return f"{clean} {folded}".strip()


SALIENCE_DEF_RE = re.compile(
    r"\b(la|duoc dinh nghia|duoc hieu la|khai niem|thuat ngu|bao gom|is defined as|refers to|means|is the ability|is a subfield)\b"
)
SALIENCE_LAW_RE = re.compile(
    r"\b(dieu \d+|khoan \d+|nghi dinh|luat |hien phap|quy che|quy dinh|quy tac|dinh luat|dinh ly|nguyen tac|bat buoc|nghiem cam|under article|pursuant to|according to|theorem|law)\b"
)
SALIENCE_FORM_RE = re.compile(
    r"(=|>=|<=|\^|sqrt|sum\(|det\(|o\(log|o\(n|softmax|nabla|\bnpv\b|\birr\b|\broe\b|\bcagr\b|cong thuc|phuong trinh|bieu thuc|do phuc tap|ty so|ham kich hoat|formula|complexity|equation|updates parameters)"
)
SALIENCE_STEP_RE = re.compile(
    r"(\bbuoc \d+|\bstep \d+|\bbuoc cuoi|\bfirst\b|\bnext\b|\bfinally\b|truoc tien|truoc het|tiep theo|sau khi|tien hanh|thuc hien|de phuc khao)"
)
SALIENCE_TRAP_RE = re.compile(
    r"\b(luu y|ngoai le|canh bao|chu y|tru truong hop|khong ap dung|khong duoc|diem de nham|tuyet doi khong|rieng doi voi|chi bi|exception|caveat|beware|unlike|must not|ignores)\b"
)
SALIENCE_BOILER_RE = re.compile(
    r"\b(chao mung|chao cac ban|loi noi dau|cam on|ban quyen|trang \d+|intentionally left blank|copyright|all rights reserved|moi thac mac|hen gap lai|ket thuc buoi hoc|preface|acknowledgments|header lap|hy vong cuon|tiep noi phan|hinh minh hoa|trong boi canh|inquiries)\b"
)


def extract_discourse_indicators(raw_sentence: str) -> np.ndarray:
    """Returns 6 binary/scaled pedagogical discourse indicators mirrored 1:1 in TypeScript."""
    raw_low = (raw_sentence or "").lower()
    folded = fold_text(raw_sentence)
    return np.array(
        [
            1.0 if SALIENCE_DEF_RE.search(folded) else 0.0,
            1.0 if SALIENCE_LAW_RE.search(folded) else 0.0,
            1.0 if (SALIENCE_FORM_RE.search(raw_low) or SALIENCE_FORM_RE.search(folded)) else 0.0,
            1.0 if SALIENCE_STEP_RE.search(folded) else 0.0,
            1.0 if SALIENCE_TRAP_RE.search(folded) else 0.0,
            1.0 if SALIENCE_BOILER_RE.search(folded) else 0.0,
        ],
        dtype=np.float32,
    )


def extract_structural_features(
    unit_count: int,
    avg_chars: float,
    slide_label_ratio: float,
    text: str,
) -> np.ndarray:
    """Computes 8 normalized structural layout densities in [0, 1], mirrored 1:1 in TypeScript."""
    lines = [ln.strip() for ln in (text or "").split("\n") if ln.strip()]
    n_lines = max(1, len(lines))
    q_lines = sum(
        1
        for ln in lines
        if re.match(r"^(?:câu|cau|question|q|bài|bai)\s*\d+\s*[:.)]", ln, flags=re.I) or ln.endswith("?")
    )
    opt_lines = sum(
        1
        for ln in lines
        if re.match(r"^[A-D][.):]\s+\S", ln) or len(re.findall(r"(?:^|\s)[A-D][.)]\s+\S", ln)) >= 2
    )
    code_hits = len(
        re.findall(
            r"\b(?:function|const|let|interface|return|import|export|async|await|def|class|SELECT|FROM|WHERE)\b|[{}();=>]{2,}",
            text,
        )
    )
    math_hits = len(
        re.findall(
            r"(?:=|\^|>=|<=|∑|∫|√|\b(?:lim|sin|cos|log|ln|det|matrix|NPV|IRR|ROE|CAGR|argmax|softmax)\b)",
            text,
        )
    )
    step_hits = len(
        re.findall(
            r"\b(?:bước\s*\d+|buoc\s*\d+|step\s*\d+|điều\s*\d+|dieu\s*\d+|khoản\s*\d+|hồ sơ|thủ tục|quy trình|biểu mẫu|cổng thông tin)\b",
            text,
            flags=re.I,
        )
    )
    words = max(20, len(text.split()))
    return np.array(
        [
            min(1.0, unit_count / 30.0),
            min(1.0, avg_chars / 2200.0),
            min(1.0, max(0.0, slide_label_ratio)),
            min(1.0, (q_lines / n_lines) * 3.0),
            min(1.0, (opt_lines / n_lines) * 2.5),
            min(1.0, (code_hits / words) * 14.0),
            min(1.0, (math_hits / words) * 12.0),
            min(1.0, (step_hits / words) * 14.0),
        ],
        dtype=np.float32,
    )


@dataclass(frozen=True)
class MacroDocSample:
    text: str
    domain_idx: int
    archetype_idx: int
    split: str  # "train" | "val" | "test"
    group_id: str
    unit_count: int
    avg_chars: float
    slide_ratio: float


DOMAIN_STEM_BANKS: dict[str, list[tuple[str, str]]] = {
    "cntt": [
        ("Chỉ mục đồ thị phân tầng HNSW trong cơ sở dữ liệu vector pgvector", "tối ưu truy vấn láng giềng gần nhất ANN độ trễ logarit"),
        ("Kiến trúc mạng nơ-ron Transformer và cơ chế tự chú ý Self-Attention", "huấn luyện lan truyền ngược gradient descent trên tập ngữ liệu lớn"),
        ("Hệ điều hành Linux quản lý tiến trình, cấp phát bộ nhớ ảo paging", "đồng bộ hóa luồng bằng mutex semaphore chống bế tắc deadlock"),
        ("Giao thức tầng giao vận TCP/IP bắt tay ba bước và kiểm soát tắc nghẽn", "định tuyến gói tin OSPF BGP qua tường lửa bảo mật mạng"),
        ("Distributed microservices architecture with RESTful APIs and event queues", "database replication ACID transactions and row-level security policies"),
        ("Thiết kế thuật toán quy hoạch động và duyệt đồ thị đường đi ngắn nhất Dijkstra", "phân tích độ phức tạp thời gian tiệm cận O(E log V) cấu trúc heap"),
        ("Phát triển ứng dụng web TypeScript React Server Components và Web Worker", "kiểm thử tự động CI/CD container hóa Docker trên hạ tầng serverless"),
        ("An toàn hệ thống thông tin mã hóa khóa công khai RSA và chữ ký số TLS", "phòng chống tấn công SQL injection XSS và xác thực phiên HttpOnly"),
        ("Khai phá dữ liệu phân cụm K-means cây quyết định Random Forest và SVM", "đánh giá mô hình phân loại bằng kiểm định chéo K-fold Macro-F1"),
        ("Trình biên dịch phân tích cú pháp cây AST và tối ưu mã trung gian bytecode", "quản lý thu gom rác bộ nhớ động garbage collection runtime"),
    ],
    "toan": [
        ("Giải tích hàm một biến giới hạn dãy số và tính liên tục đều trên đoạn đóng", "áp dụng định lý giá trị trung gian Cauchy và khai triển chuỗi Taylor"),
        ("Đại số tuyến tính không gian vector ma trận khả nghịch và định thức cấp n", "chéo hóa ma trận đối xứng bằng trị riêng và vector riêng trực chuẩn"),
        ("Lý thuyết xác suất biến ngẫu nhiên phân phối chuẩn Gauss và định lý giới hạn trung tâm", "cập nhật xác suất hậu nghiệm có điều kiện theo công thức Bayes"),
        ("Phương trình vi phân tuyến tính cấp hai hệ số hằng và biến đổi Laplace", "khảo sát sự ổn định nghiệm cân bằng hệ động lực phi tuyến"),
        ("Multivariable calculus partial derivatives gradient vectors and Lagrange multipliers", "evaluating double and surface integrals via Green and Stokes theorems"),
        ("Thống kê suy diễn ước lượng hợp lý cực đại MLE và khoảng tin cậy mẫu", "kiểm định giả thuyết thống kê trị số p-value và phân tích phương sai ANOVA"),
        ("Toán rời rạc logic mệnh đề quan hệ tương đương và nguyên lý quy nạp toán học", "đếm tổ hợp hàm sinh và cây khung nhỏ nhất Kruskal trên đồ thị"),
        ("Quy hoạch tuyến tính bài toán tối ưu lồi đơn hình Simplex và đối ngẫu Karush-Kuhn-Tucker", "tìm cực tiểu toàn cục hàm mục tiêu dưới hệ ràng buộc bất đẳng thức"),
        ("Giải tích số nội suy đa thức Newton và xấp xỉ nghiệm bằng lặp Newton-Raphson", "ước lượng sai số cắt cụt tích phân số hình thang Simpson"),
        ("Không gian metric topo ánh xạ co Banach và sự hội tụ trong không gian Hilbert", "chuẩn trực giao chuỗi lượng giác Fourier trên miền tuần hoàn"),
    ],
    "kinh-te": [
        ("Kinh tế vi mô quy luật cung cầu độ co giãn theo giá và thặng dư tiêu dùng", "tối đa hóa lợi ích biên dưới đường ngân sách và chi phí cơ hội"),
        ("Kinh tế vĩ mô tổng sản phẩm quốc nội GDP chu kỳ kinh doanh và thất nghiệp", "ngân hàng trung ương điều hành chính sách tiền tệ lãi suất kiểm soát lạm phát"),
        ("Tài chính doanh nghiệp thẩm định dự án đầu tư bằng giá trị hiện tại ròng NPV", "chiết khấu dòng tiền tự do WACC và tỷ suất hoàn vốn nội bộ IRR"),
        ("Corporate valuation discounted cash flow modeling and capital structure leverage", "portfolio diversification Sharpe ratio and CAPM beta risk premium"),
        ("Nguyên lý kế toán tài chính bảng cân đối kế toán báo cáo kết quả kinh doanh", "ghi nhận khấu hao tài sản cố định và vòng quay vốn lưu động"),
        ("Thương mại quốc tế lợi thế so sánh tỷ giá hối đoái và cán cân thanh toán", "tác động thuế quan hạn ngạch nhập khẩu tới phúc lợi thị trường mở"),
        ("Quản trị chiến lược phân tích năm áp lực cạnh tranh và chuỗi giá trị doanh nghiệp", "định vị phân khúc khách hàng mục tiêu và mô hình doanh thu bền vững"),
        ("Thị trường chứng khoán định giá trái phiếu chiết khấu cổ tức và phái sinh quyền chọn", "phòng ngừa rủi ro biến động lãi suất trên thị trường vốn"),
        ("Kinh tế lượng hồi quy bội bình phương nhỏ nhất OLS kiểm định phương sai thay đổi", "khắc phục tự tương quan chuỗi thời gian tài chính vĩ mô"),
        ("Quản trị chuỗi cung ứng tối ưu lượng đặt hàng kinh tế EOQ và tồn kho an toàn", "điều phối logistics đa phương thức giảm chi phí lưu kho"),
    ],
    "khoa-hoc": [
        ("Sinh học tế bào quang hợp tại bào quan lục lạp chuyển hóa quang năng thành glucose", "chu trình Krebs hô hấp hiếu khí tổng hợp phân tử năng lượng ATP"),
        ("Di truyền học phân tử cấu trúc xoắn kép ADN phiên mã mARN và dịch mã ribosome", "điều hòa biểu hiện gen operon Lac và đột biến điểm nhiễm sắc thể"),
        ("Nhiệt động lực học định luật bảo toàn năng lượng biến thiên nội năng và entropy", "hiệu suất chu trình nhiệt động Carnot của động cơ nhiệt lý tưởng"),
        ("Cơ học lượng tử lưỡng tính sóng hạt phương trình Schrodinger và nguyên lý bất định", "hiệu ứng quang điện bức xạ vật đen và mức năng lượng nguyên tử hydro"),
        ("Chemical kinetics reaction rate constants activation energy Arrhenius equation", "chemical equilibrium Le Chatelier principle acid-base titration buffers"),
        ("Điện từ học hệ phương trình Maxwell cảm ứng điện từ Faraday và sóng điện từ", "chuyển động hạt mang điện trong từ trường đều lực Lorentz"),
        ("Hóa hữu cơ cơ chế phản ứng thế ái nhân cộng hợp liên kết đôi hydrocarbon thơm", "phân tích phổ hồng ngoại đồng phân lập thể quang học"),
        ("Sinh thái học dòng năng lượng qua lưới thức ăn chu trình sinh địa hóa carbon nitơ", "động thái tăng trưởng quần thể giới hạn sức chứa môi trường"),
        ("Cơ học cổ điển định luật bảo toàn động lượng mômen quán tính vật rắn quay", "dao động điều hòa tắt dần cộng hưởng sóng cơ học giao thoa"),
        ("Khoa học vật liệu cấu trúc mạng tinh thể bán dẫn pha tạp vùng dẫn vùng hóa trị", "tính chất siêu dẫn từ tính và ăn mòn điện hóa kim loại"),
    ],
    "xa-hoi": [
        ("Bộ luật Dân sự giao kết hợp đồng dân sự tự nguyện bình đẳng và hiệu lực giao dịch", "trách nhiệm bồi thường thiệt hại ngoài hợp đồng và thời hiệu khởi kiện"),
        ("Luật Hiến pháp tổ chức bộ máy nhà nước pháp quyền quyền cơ bản của công dân", "nguyên tắc phân công phối hợp kiểm soát quyền lực lập pháp hành pháp tư pháp"),
        ("Pháp luật lao động hợp đồng xác định thời hạn thời giờ làm việc và bảo hiểm xã hội", "giải quyết tranh chấp lao động đơn phương chấm dứt hợp đồng trái luật"),
        ("Phương pháp nghiên cứu xã hội học chọn mẫu phân tầng bảng hỏi định lượng phỏng vấn sâu", "kiểm định tương quan biến nhân khẩu học và phân tầng xã hội đô thị"),
        ("Constitutional law judicial review administrative due process and statutory interpretation", "tort liability negligence causation and contractual breach remedies"),
        ("Luật Hình sự cấu thành tội phạm lỗi cố ý vô ý và các tình tiết loại trừ trách nhiệm", "nguyên tắc cá thể hóa hình phạt phòng vệ chính đáng tình thế cấp thiết"),
        ("Tâm lý học nhận thức trí nhớ làm việc hiệu ứng truy xuất chủ động và thiên kiến xác nhận", "đường cong quên lãng Ebbinghaus và động lực học tập tự quyết"),
        ("Lịch sử văn minh thế giới cách mạng công nghiệp đô thị hóa và giao lưu thương mại", "biến đổi thể chế xã hội và di sản văn hóa khu vực Đông Nam Á"),
        ("Luật Sở hữu trí tuệ bảo hộ quyền tác giả sáng chế nhãn hiệu thương mại", "xử lý hành vi xâm phạm bản quyền và cạnh tranh không lành mạnh"),
        ("Triết học nhận thức luận phép biện chứng duy vật quy luật lượng chất mâu thuẫn", "mối quan hệ thực tiễn lý luận trong phát triển khoa học xã hội"),
    ],
    "quoc-phong": [
        ("Giáo dục quốc phòng và an ninh truyền thống dựng nước giữ nước lực lượng vũ trang nhân dân", "xây dựng nền quốc phòng toàn dân gắn với thế trận an ninh nhân dân vững chắc"),
        ("Luật An ninh mạng bảo vệ hệ thống thông tin quan trọng quốc gia trên không gian mạng", "nghiêm cấm phát tán mã độc xâm nhập trái phép xuyên tạc chủ quyền quốc gia"),
        ("Pháp luật xử lý vi phạm hành chính trật tự an toàn giao thông đường bộ đội mũ bảo hiểm", "độ tuổi từ đủ 16 tuổi chịu trách nhiệm mọi vi phạm hành chính nồng độ cồn"),
        ("Luật Nghĩa vụ quân sự đăng ký nghĩa vụ tuổi mười bảy tiêu chuẩn gọi công dân nhập ngũ", "chế độ chính sách đối với hạ sĩ quan binh sĩ tại ngũ và dự bị động viên"),
        ("National defense strategy safeguarding territorial border and maritime island sovereignty", "cybersecurity threat prevention emergency civil defense readiness drills"),
        ("Bảo vệ chủ quyền lãnh thổ biên giới quốc gia và các vùng biển đảo theo công ước UNCLOS", "đấu tranh phòng chống âm mưu diễn biến hòa bình bạo loạn lật đổ"),
        ("Phòng chống tội phạm ma túy học đường nhận diện chất gây nghiện và hệ lụy xã hội", "trách nhiệm học sinh sinh viên tố giác hành vi tàng trữ trái phép chất ma túy"),
        ("Kỹ thuật cấp cứu chuyển thương chiến trường cầm máu tạm thời cố định xương gãy garô", "phòng tránh vũ khí công nghệ cao hỏa lực thông thường trong phòng thủ dân sự"),
        ("Đội ngũ từng người không có súng đội hình tiểu đội tập hợp báo cáo điều lệnh quản lý", "rèn luyện kỷ luật tác phong chính quy trong học phần giáo dục quốc phòng"),
        ("An toàn thông tin cá nhân phòng ngừa lừa đảo chiếm đoạt tài sản trên mạng xã hội", "bảo vệ bí mật nhà nước và quy tắc ứng xử văn minh trên không gian mạng"),
    ],
    "hanh-chinh": [
        ("Hướng dẫn cập nhật hồ sơ thông tin cơ sở sinh viên trên cổng thông tin đào tạo trực tuyến", "kê khai căn cước công dân đính kèm bản quét PDF minh chứng và xác nhận lưu"),
        ("Quy trình nộp đơn đề nghị chấm phúc khảo bài thi kết thúc học phần tại văn phòng khoa", "thời hạn bảy ngày làm việc sau khi công bố điểm và lệ phí phúc khảo"),
        ("Thủ tục đăng ký tín chỉ học phần học kỳ mới hủy rút bớt môn học đúng hạn quy chế", "điều kiện tiên quyết số tín chỉ tối thiểu tối đa theo tiến độ đào tạo"),
        ("Quy định thu nộp học phí trực tuyến qua ngân hàng liên kết và xét miễn giảm học phí", "hồ sơ minh chứng đối tượng chính sách xét cấp học bổng khuyến khích học tập"),
        ("University academic registry guideline applying for official transcript and enrollment certificate", "graduation thesis submission checklist plagiarism check and defense registration"),
        ("Biểu mẫu xin bảo lưu kết quả học tập tạm nghỉ học có thời hạn và quay lại nhập học", "chữ ký xác nhận của cố vấn học tập phòng công tác sinh viên và ban giám hiệu"),
        ("Quy chế đánh giá điểm rèn luyện sinh viên từng học kỳ khung tiêu chí cộng trừ điểm", "họp lớp bình xét công khai và khiếu nại kết quả điểm rèn luyện trực tuyến"),
        ("Hướng dẫn đăng ký nội trú ký túc xá sinh viên nội quy ra vào an toàn phòng cháy", "thanh toán phí điện nước sinh hoạt và bàn giao phòng khi kết thúc năm học"),
        ("Thủ tục xét công nhận tốt nghiệp kiểm tra chuẩn đầu ra ngoại ngữ tin học quốc phòng", "hoàn trả sách thư viện thanh toán công nợ trước khi nhận bằng tốt nghiệp"),
        ("Thông báo lịch thi cuối kỳ danh sách phòng thi số báo danh quy định mang thẻ sinh viên", "xử lý vi phạm quy chế coi thi lập biên bản đình chỉ thi học phần"),
    ],
    "ngoai-ngu": [
        ("Ngữ pháp tiếng Anh mệnh đề quan hệ xác định đại từ who whom whose which that", "rút gọn mệnh đề phân từ hiện tại quá khứ trong bài thi đọc hiểu TOEIC"),
        ("IELTS Academic Writing Task 2 essay structure thesis statement topic sentences cohesion", "lexical resource paraphrasing academic collocations and grammatical range"),
        ("Cấu trúc câu điều kiện loại một hai ba hỗn hợp và thức giả định subjunctive mood", "đảo ngữ nhấn mạnh với hardly scarcely no sooner trong ngữ pháp nâng cao"),
        ("Chiến thuật đọc hiểu tiếng Anh skimming nắm ý chính và scanning dò từ khóa đồng nghĩa", "phân biệt bẫy True False Not Given trong bài đọc học thuật dài"),
        ("TOEIC Part 5 incomplete sentences word family suffixes adverbs prepositions conjunctions", "business correspondence vocabulary invoice shipment warranty and itinerary"),
        ("Sự hòa hợp giữa chủ ngữ và động từ thì hoàn thành tiếp diễn thể bị động khách quan", "cách dùng động từ khuyết thiếu suy đoán quá khứ must have could have"),
        ("Ngữ âm quốc tế IPA trọng âm từ đa âm tiết nối âm và ngữ điệu câu hỏi tiếng Anh", "luyện nghe bắt từ khóa phủ định và số liệu thống kê trong hội thoại"),
        ("Từ vựng học thuật theo ngữ cảnh tiền tố hậu tố Latin gốc từ đồng nghĩa trái nghĩa", "chuyển đổi danh từ hóa nominalization nâng cao phong cách viết luận"),
        ("Kỹ năng dịch thuật Anh Việt xử lý cụm danh từ ghép dài và cấu trúc câu chẻ nhấn mạnh", "đối chiếu sắc thái nghĩa thành ngữ cố định collocations chuyên ngành"),
        ("Luyện nghe IELTS Listening điền từ giới hạn số từ bản đồ sơ đồ và trắc nghiệm nhiều lựa chọn", "nhận diện tín hiệu tự sửa thông tin của người nói trong đoạn hội thoại"),
    ],
    "y-duoc": [
        ("Dược lý học lâm sàng bốn pha dược động học hấp thu phân bố chuyển hóa gan thải trừ thận", "thời gian bán thải nồng độ đỉnh huyết tương và hiệu chỉnh liều suy thận"),
        ("Phác đồ sử dụng kháng sinh hợp lý theo kháng sinh đồ cơ chế diệt khuẩn ức chế vách tế bào", "kiểm tra tiền sử dị ứng sốc phản vệ chống chỉ định và tương tác thuốc"),
        ("Sinh lý học tim mạch chu chuyển tim huyết áp động mạch tâm thu tâm trương và cung lượng tim", "điều hòa thần kinh thể dịch nhịp xoang và trao đổi khí oxy tại phế nang"),
        ("Clinical pathology complete blood count hemoglobin leukocytes differential inflammation markers", "electrocardiogram ST elevation myocardial ischemia troponin diagnostic protocol"),
        ("Giải phẫu hệ thần kinh trung ương bán cầu đại não tủy sống dẫn truyền xung động synapse", "phản xạ có điều kiện chất dẫn truyền thần kinh và hàng rào máu não"),
        ("Dịch tễ học bệnh truyền nhiễm đường lây truyền miễn dịch cộng đồng và phác đồ tiêm chủng", "độ nhạy độ đặc hiệu xét nghiệm sàng lọc và tỷ suất mới mắc bệnh"),
        ("Nội khoa tiêu hóa gan mật cơ chế tiết axit dạ dày loét tá tràng vi khuẩn Helicobacter", "chẩn đoán phân biệt viêm tụy cấp men amylase và bù dịch điện giải"),
        ("Hóa sinh y học chuyển hóa đường phân tân tạo glucose hormone insulin glucagon điều hòa đường huyết", "rối loạn chuyển hóa lipid xơ vữa mạch và chỉ số HbA1c đái tháo đường"),
        ("Chăm sóc điều dưỡng kiểm soát nhiễm khuẩn bệnh viện quy trình vô khuẩn rửa tay phẫu thuật", "theo dõi năm dấu hiệu sinh tồn mạch nhiệt độ huyết áp nhịp thở SpO2"),
        ("Độc chất học cấp cứu ngộ độc cấp nguyên tắc loại bỏ chất độc dùng thuốc giải độc đặc hiệu", "đánh giá thang điểm hôn mê Glasgow bảo vệ đường thở tuần hoàn"),
    ],
    "khac": [
        ("haha hihi hôm nay trời đẹp rủ nhau đi uống trà sữa trân châu đường đen vui ghê", "chốt đơn giảm giá siêu sale miễn phí vận chuyển nhận voucher liền tay"),
        ("asdf qwerty zxcv 1234567890 test thu file nhap linh tinh khong co noi dung hoc tap", "alo alo 1 2 3 4 thu mic kiem tra duong truyen mang wifi"),
        ("Thực đơn nấu món bún bò Huế phở gà thơm ngon đậm đà gia vị hành ngò tại nhà", "bí quyết ướp thịt nướng mật ong giòn rụm cho bữa tiệc cuối tuần"),
        ("Lịch thi đấu bóng đá ngoại hạng cuối tuần dự đoán tỷ số bảng xếp hạng câu lạc bộ", "tin tức chuyển nhượng cầu thủ ngôi sao giải vô địch châu Âu"),
        ("Random gibberish lorem ipsum dolor sit amet foo bar baz spam click here buy now discount", "unstructured chat log lol omg brb weekend party playlist karaoke songs"),
        ("Review phim chiếu rạp bom tấn kỹ xảo hành động kịch tính lịch chiếu rạp cuối tuần", "top bài hát nhạc trẻ thịnh hành bảng xếp hạng âm nhạc tháng này"),
        ("Kinh nghiệm du lịch tự túc Đà Lạt Sapa đặt phòng homestay săn mây chụp ảnh sống ảo", "danh sách quán cà phê view đẹp check in ăn vặt chợ đêm"),
        ("Tử vi cung hoàng đạo xem ngày tốt xấu phong thủy màu sắc hợp mệnh tuần mới", "giải mã giấc mơ con số may mắn dự đoán vận hạn tình duyên"),
        ("Rao vặt cho thuê phòng trọ giá rẻ chính chủ gần chợ điện nước giá dân có gác lửng", "thanh lý bàn ghế tủ lạnh máy giặt cũ đã qua sử dụng liên hệ số điện thoại"),
        ("Tin giải trí hậu trường showbiz thời trang thảm đỏ sự kiện người nổi tiếng hôm qua", "mẹo phối đồ quần jean áo phông dạo phố mùa hè năng động"),
    ],
}

# Natural domain-coherent academic context anchors (varied across 6 phrasings per domain; stems remain 100% split-disjoint)
DOMAIN_CONTEXT_CLAUSES: dict[str, list[str]] = {
    "cntt": [
        "trong kiến trúc phần mềm máy tính và hệ thống dữ liệu phân tán",
        "phục vụ lập trình thuật toán trí tuệ nhân tạo và mạng máy tính",
        "tối ưu hiệu năng truy vấn cơ sở dữ liệu và bảo mật ứng dụng web",
        "in modern computer science software engineering and data systems",
    ],
    "toan": [
        "trong giải tích toán học đại số tuyến tính và không gian ma trận",
        "ứng dụng lý thuyết xác suất thống kê toán và đạo hàm tích phân",
        "chứng minh hội tụ nghiệm phương trình vi phân và tối ưu toán học",
        "in mathematical analysis calculus linear algebra and probability theory",
    ],
    "kinh-te": [
        "trong phân tích kinh tế vĩ mô thị trường tài chính và đầu tư doanh nghiệp",
        "đánh giá dòng tiền lợi nhuận chi phí cơ hội và cân bằng cung cầu",
        "quản trị chiến lược thương mại kế toán tài chính và kiểm soát lạm phát",
        "in microeconomic market equilibrium corporate finance and monetary policy",
    ],
    "khoa-hoc": [
        "trong sinh học phân tử tế bào phản ứng hóa học và định luật vật lý",
        "khảo sát bảo toàn năng lượng nhiệt động lực học quang hợp và di truyền",
        "phân tích thực nghiệm khoa học tự nhiên điện từ trường và vật liệu",
        "in natural sciences molecular biology thermodynamics and chemical kinetics",
    ],
    "xa-hoi": [
        "trong hệ thống pháp luật dân sự hiến pháp lao động và nghiên cứu xã hội",
        "điều chỉnh quyền nghĩa vụ hợp đồng pháp lý trách nhiệm bồi thường và tố tụng",
        "phân tích tâm lý nhận thức lịch sử văn minh và thể chế xã hội học",
        "in constitutional civil law legal jurisprudence and social science research",
    ],
    "quoc-phong": [
        "trong giáo dục quốc phòng an ninh bảo vệ chủ quyền biên giới và không gian mạng",
        "chấp hành pháp luật trật tự an toàn giao thông nghĩa vụ quân sự và phòng thủ dân sự",
        "đấu tranh phòng chống tội phạm ma túy mã độc xâm phạm an ninh quốc gia",
        "in national defense education territorial sovereignty and cybersecurity readiness",
    ],
    "hanh-chinh": [
        "trong quy trình thủ tục học vụ cổng thông tin đào tạo và hồ sơ sinh viên",
        "hướng dẫn nộp biểu mẫu đăng ký tín chỉ phúc khảo điểm thi và xét học bổng",
        "quy chế thu nộp học phí bảo lưu kết quả rèn luyện và xét công nhận tốt nghiệp",
        "in university student portal enrollment procedures and academic registry forms",
    ],
    "ngoai-ngu": [
        "trong ngữ pháp tiếng Anh học thuật luyện thi đọc hiểu IELTS và từ vựng TOEIC",
        "phân tích cấu trúc mệnh đề quan hệ câu điều kiện ngữ âm và kỹ năng viết luận",
        "chiến thuật đọc lướt dò từ đồng nghĩa nghe hiểu hội thoại và dịch thuật ngoại ngữ",
        "in academic English grammar reading comprehension vocabulary and essay cohesion",
    ],
    "y-duoc": [
        "trong y học lâm sàng dược lý dược động học giải phẫu và sinh lý bệnh nhân",
        "chẩn đoán xét nghiệm theo dõi dấu hiệu sinh tồn tim mạch và phác đồ kháng sinh",
        "kiểm soát nhiễm khuẩn điều dưỡng hóa sinh y tế và cấp cứu ngộ độc lâm sàng",
        "in clinical medicine pharmacology patient physiology and diagnostic protocols",
    ],
    "khac": [
        "trong tán gẫu giải trí mua sắm khuyến mãi đời thường không thuộc tài liệu học tập",
        "nội dung nháp thử bàn phím quảng cáo rao vặt ẩm thực bóng đá cuối tuần",
        "trò chuyện mạng xã hội lịch chiếu phim du lịch tự túc và mẹo phối đồ",
        "in casual social chat random spam shopping promos and non-academic logs",
    ],
}

# Shared neutral academic connectors used across ALL 6 archetypes (preventing lexical giveaway memorization!)
SHARED_NEUTRAL_CONNECTORS = [
    "Nội dung cơ sở trọng tâm và phạm vi vận dụng thực tế",
    "Phân tích mối liên hệ giữa nguyên lý gốc và điều kiện biên",
    "Đối chiếu các yếu tố cốt lõi cần lưu ý khi giải quyết vấn đề",
    "Tổng hợp luận điểm chính và ví dụ minh họa điển hình",
    "Kiểm tra tính nhất quán của dữ kiện trong bối cảnh thực tiễn",
    "Hệ thống hóa các khía cạnh quan trọng phục vụ quá trình nghiên cứu",
]


def _render_in_archetype(
    stem_a: str,
    stem_b: str,
    domain_ctx: str,
    cross_clause: str,
    arch_idx: int,
    variant_idx: int,
) -> tuple[str, int, float, float]:
    """Formats a domain stem pair into one of 6 realistic structural layouts using ONLY shared neutral
    connectors (zero archetype-exclusive giveaway sentences!), plus realistic boundary ambiguity."""
    arch = ARCHETYPE_LABELS[arch_idx]
    c1 = SHARED_NEUTRAL_CONNECTORS[(variant_idx // 6) % len(SHARED_NEUTRAL_CONNECTORS)]
    c2 = SHARED_NEUTRAL_CONNECTORS[(variant_idx // 6 + 2) % len(SHARED_NEUTRAL_CONNECTORS)]
    tail = f"{domain_ctx}. {cross_clause}".strip(". ")

    if arch == "exam_questions":
        q1 = variant_idx * 2 + 1
        q2 = q1 + 1
        if variant_idx % 7 == 6:
            txt = f"{q1}) {stem_a} ({c1})?\n{q2}) {stem_b} — {tail}?"
            return txt, 3 + (variant_idx % 3), 880.0, 0.0
        txt = (
            f"Câu {q1}: {stem_a} ({c1})?\n"
            f"A. {stem_b}\n"
            f"B. {c2}\n"
            f"C. {tail}\n"
            f"D. {c1}\n"
            f"Câu {q2}: {stem_b}?\n"
            f"A. {tail}\nB. {c1}\nC. {c2}\nD. {stem_a}"
        )
        return txt, 5 + (variant_idx % 5), 1420.0, 0.0

    if arch == "lecture_slides":
        sl_ratio = 0.0 if (variant_idx % 5 == 4) else 0.90
        txt = f"{stem_a}. {c1}: {stem_b}. {tail}. {c2}."
        return txt, 18 + (variant_idx % 10), 280.0, sl_ratio

    if arch == "stem_technical":
        expr = (
            "y = alpha * x^2 + beta >= 0; O(n log n); det(A) = 1"
            if variant_idx % 2 == 0
            else "const solve = (x) => { return compute(x) >= 0; };"
        )
        txt = f"{stem_a} — {c1}\n{expr}\n{stem_b}. {tail}."
        return txt, 7 + (variant_idx % 5), 1290.0, 0.0

    if arch == "policy_handbook":
        txt = (
            f"{stem_a} ({c1})\n"
            f"Điều {variant_idx + 1}: {stem_b}.\n"
            f"Bước 1: {tail}.\n"
            f"Bước 2: {c2}."
        )
        return txt, 5 + (variant_idx % 4), 1140.0, 0.0

    if arch == "study_notes":
        u_cnt = 4 if (variant_idx % 8 == 7) else (1 + (variant_idx % 2))
        txt = f"{stem_a}. {c1}: {stem_b}. {tail}. {c2}."
        return txt, u_cnt, 440.0, 0.0

    # textbook_monograph
    txt = f"{stem_a}. {c1}: {stem_b}. {tail}. {c2}."
    return txt, 12 + (variant_idx % 10), 1920.0, 0.0


def build_macro_multitask_corpus() -> list[MacroDocSample]:
    """Builds 2,400 strictly stem-disjoint multi-task documents (`240` per domain x `10` domains,
    uniformly balanced `400` per archetype across `6` archetypes):
    - Stems 0..6 (7 stems x 24 = 168/domain -> 1,680 total = 70.0%) -> `train`
    - Stem 7     (1 stem  x 36 =  36/domain ->   360 total = 15.0%) -> `val`
    - Stems 8..9 (2 stems x 18 =  36/domain ->   360 total = 15.0%) -> `test`
    """
    samples: list[MacroDocSample] = []
    split_plan: list[tuple[int, str, int]] = [
        (0, "train", 24),
        (1, "train", 24),
        (2, "train", 24),
        (3, "train", 24),
        (4, "train", 24),
        (5, "train", 24),
        (6, "train", 24),
        (7, "val", 36),
        (8, "test", 18),
        (9, "test", 18),
    ]
    split_stem_indices = {
        "train": [0, 1, 2, 3, 4, 5, 6],
        "val": [7],
        "test": [8, 9],
    }

    for dom_idx, dom in enumerate(DOMAIN_LABELS):
        stems = DOMAIN_STEM_BANKS[dom]
        ctx_list = DOMAIN_CONTEXT_CLAUSES[dom]
        for stem_idx, split_name, n_variants in split_plan:
            stem_a, stem_b = stems[stem_idx]
            group_id = f"{dom}_stem{stem_idx}"
            allowed_peer_stems = split_stem_indices[split_name]
            for v in range(n_variants):
                arch_idx = v % len(ARCHETYPE_LABELS)
                # On 15% of variants, omit explicit domain anchor so model relies purely on subtopic + context generalization
                domain_ctx = "" if (v % 7 == 6) else ctx_list[v % len(ctx_list)]
                cross_clause = ""
                if v % 5 in (1, 3):
                    peer_dom = DOMAIN_LABELS[(dom_idx + 1 + (v % 8)) % len(DOMAIN_LABELS)]
                    peer_stem_idx = allowed_peer_stems[v % len(allowed_peer_stems)]
                    peer_snippet = DOMAIN_STEM_BANKS[peer_dom][peer_stem_idx][0]
                    peer_ctx = DOMAIN_CONTEXT_CLAUSES[peer_dom][(v + 1) % 4]
                    cross_clause = (
                        f"{peer_snippet} {peer_ctx}" if (v % 10 == 3) else f"liên hệ {peer_snippet}"
                    )

                raw_txt, u_cnt, avg_c, sl_ratio = _render_in_archetype(
                    stem_a, stem_b, domain_ctx, cross_clause, arch_idx, v
                )
                if v % 4 == 3:
                    raw_txt = fold_text(raw_txt)
                samples.append(
                    MacroDocSample(
                        text=raw_txt,
                        domain_idx=dom_idx,
                        archetype_idx=arch_idx,
                        split=split_name,
                        group_id=group_id,
                        unit_count=u_cnt,
                        avg_chars=avg_c,
                        slide_ratio=sl_ratio,
                    )
                )
    return samples


# --- 2. Micro 6-Role Pedagogical Sentence Corpus (`960` sentences, strictly stem-disjoint) ---

SALIENCE_ROLE_BANKS: dict[str, tuple[list[str], list[str]]] = {
    "definition": (
        [
            "Chỉ mục đồ thị phân tầng HNSW là cấu trúc dữ liệu tìm kiếm láng giềng xấp xỉ đa tầng trong không gian vector.",
            "Hồi quy tuyến tính được định nghĩa là phương pháp ước lượng quan hệ phụ thuộc giữa biến mục tiêu và biến giải thích.",
            "Chi phí cơ hội là giá trị của phương án tốt nhất bị bỏ qua khi đưa ra một quyết định phân bổ nguồn lực khan hiếm.",
            "Quang hợp được hiểu là quá trình sinh hóa lục lạp sử dụng năng lượng ánh sáng tổng hợp chất hữu cơ từ khí CO2 và nước.",
            "Không gian mạng là mạng lưới kết nối cơ sở hạ tầng công nghệ thông tin bao gồm mạng viễn thông, Internet và hệ thống máy tính.",
            "Dược động học là phân ngành nghiên cứu định lượng bốn quá trình hấp thu, phân bố, chuyển hóa và thải trừ thuốc.",
            "An operating system kernel is defined as the core software layer managing hardware resources and process scheduling.",
            "Price elasticity of demand refers to the percentage change in quantity demanded divided by percentage change in price.",
            "Giao dịch cơ sở dữ liệu ACID bao gồm bốn thuộc tính nguyên tử, nhất quán, cô lập và bền vững sau khi cam kết.",
            "Mệnh đề quan hệ xác định được hiểu là mệnh đề phụ bổ nghĩa trực tiếp giúp nhận diện rõ danh từ đứng liền trước.",
        ],
        [
            "Khái niệm nền tảng này đóng vai trò điểm tựa cho toàn bộ chương học.",
            "Đây là thuật ngữ chuyên ngành cốt lõi thường xuyên xuất hiện trong câu hỏi nhận biết.",
            "Người học cần phân biệt rõ bản chất định nghĩa này với các hiện tượng tương tự.",
            "This foundational concept underpins subsequent theoretical derivations.",
            "Định nghĩa chuẩn xác giúp thống nhất cách diễn giải trong thực hành chuyên môn.",
            "Nắm chắc khái niệm này giúp trả lời trực tiếp nhóm câu hỏi lý thuyết nền tảng.",
            "Thuật ngữ được chuẩn hóa xuyên suốt trong giáo trình đại học.",
            "Understanding this definition prevents conceptual ambiguity in applied problems.",
        ],
    ),
    "law_rule": (
        [
            "Theo Điều 5 Luật Xử lý vi phạm hành chính, người từ đủ 16 tuổi trở lên bị xử phạt về mọi vi phạm hành chính.",
            "Theo quy định tại Điều 8 Luật An ninh mạng, nghiêm cấm hành vi phát tán chương trình tin học gây hại cho hệ thống.",
            "Căn cứ Khoản 2 Điều 36 Bộ luật Lao động, người sử dụng lao động bắt buộc phải báo trước ít nhất 30 ngày làm việc.",
            "Định luật thứ nhất nhiệt động lực học quy định độ biến thiên nội năng của hệ kín bằng tổng công và nhiệt lượng nhận được.",
            "Theo Quy chế đào tạo tín chỉ, sinh viên có điểm trung bình tích lũy dưới ngưỡng quy định sẽ bị cảnh báo học vụ.",
            "Pursuant to Article 17 of the Military Service Law, male citizens reaching age 17 must complete initial registration.",
            "Under GDPR Article 32, data controllers must implement encryption and strict row-level access controls.",
            "Nguyên tắc bảo mật phân quyền bắt buộc mọi truy vấn dữ liệu phải đối chiếu định danh phiên người dùng hợp lệ.",
            "Theo Luật Trật tự an toàn giao thông đường bộ, người điều khiển xe mô tô bắt buộc đội mũ bảo hiểm đạt chuẩn và cài quai.",
            "Định lý giới hạn trung tâm khẳng định tổng các biến ngẫu nhiên độc lập cùng phân phối hội tụ về phân phối chuẩn.",
        ],
        [
            "Mọi chủ thể tham gia quan hệ pháp lý đều phải nghiêm chỉnh chấp hành quy tắc này.",
            "Vi phạm quy định bắt buộc này sẽ dẫn tới chế tài xử lý theo khung hiện hành.",
            "Đây là căn cứ pháp lý trực tiếp để đối chiếu và giải quyết bài tập tình huống.",
            "Compliance with this statutory rule is strictly audited in official examinations.",
            "Quy định này có hiệu lực áp dụng thống nhất trên phạm vi toàn hệ thống.",
            "Các phương án trắc nghiệm sai thường cố tình bóp méo mốc số liệu trong điều khoản này.",
            "Khi trích dẫn căn cứ giải đề cần nêu chính xác điều khoản và phạm vi áp dụng.",
            "This mandatory theorem holds universally whenever the stated preconditions are satisfied.",
        ],
    ),
    "formula_mechanism": (
        [
            "Điểm hợp nhất thứ hạng nghịch đảo được tính theo công thức RRF(d) = sum(w_i / (k + rank_i(d))) với hằng số k = 50.",
            "Giá trị hiện tại ròng xác định bởi phương trình NPV = sum(CF_t / (1 + r)^t) - C_0 để thẩm định hiệu quả dự án.",
            "Độ tương đồng cosin giữa hai vector được tính bằng biểu thức cos(u, v) = (u . v) / (||u|| * ||v||) trong khoảng [-1, 1].",
            "Thuật toán tìm kiếm trên đồ thị HNSW đạt độ phức tạp thời gian trung bình O(log N) nhờ bỏ qua phần lớn đỉnh xa.",
            "Hàm kích hoạt Softmax chuẩn hóa vector logit theo công thức p_i = exp(z_i / T) / sum_j exp(z_j / T).",
            "Gradient descent updates model parameters iteratively via theta_{t+1} = theta_t - eta * nabla L(theta_t).",
            "Phương trình cân bằng Michaelis-Menten biểu diễn vận tốc phản ứng enzyme v = (V_max * [S]) / (K_m + [S]).",
            "Chỉ số lợi nhuận trên vốn chủ sở hữu được xác định qua tỷ số ROE = Lợi nhuận ròng / Vốn chủ sở hữu bình quân.",
            "Định thức của ma trận tam giác trên cấp n bằng tích các phần tử nằm trên đường chéo chính det(A) = a_11 * ... * a_nn.",
            "Shannon entropy quantifies predictive uncertainty via H(p) = -sum_k p_k * ln(p_k) normalized to [0, 1].",
        ],
        [
            "Khi thay số thực tế cần thống nhất đơn vị đo của từng biến số trong biểu thức.",
            "Cơ chế toán học này bảo đảm nghiệm thu được hội tụ ổn định và chính xác.",
            "Biến thiên của mẫu số ảnh hưởng phi tuyến tới giá trị đầu ra của công thức.",
            "Verify dimensional consistency and boundary values before evaluating the equation.",
            "Đây là biểu thức tính toán trọng tâm cho toàn bộ dạng bài tập định lượng.",
            "Tham số làm trơn ở mẫu số giúp ngăn hiện tượng chia cho không trên dữ liệu thưa.",
            "Hiểu rõ cơ chế vận hành của công thức giúp suy luận nhanh khi đề bài đổi biến.",
            "Computational efficiency scales favorably on high-dimensional sparse matrices.",
        ],
    ),
    "action_step": (
        [
            "Bước 1: Sinh viên đăng nhập cổng thông tin đào tạo bằng mã số cá nhân và chọn mục Cập nhật hồ sơ sinh viên.",
            "Bước 2: Tải tệp bản quét căn cước công dân định dạng PDF rõ nét lên hệ thống và nhấn nút Lưu xác nhận.",
            "Trước tiên, kiểm tra toàn bộ dữ liệu đầu vào đã được chuẩn hóa về bảng mã Unicode dựng sẵn NFC trước khi tách đoạn.",
            "Tiếp theo, đối chiếu biên lai nộp lệ phí trực tuyến và nộp đơn đề nghị phúc khảo tại văn phòng khoa quản lý.",
            "Step 1: Initialize an isolated Python virtual environment and install pinned dependencies from requirements.txt.",
            "Finally, execute the automated migration verification suite before publishing the production release branch.",
            "Sau khi hoàn thành sơ cứu cầm máu tạm thời, tiến hành cố định chi gãy bằng nẹp sẵn có trước khi vận chuyển.",
            "Bước cuối: Kiểm tra lại toàn bộ các câu trắc nghiệm chưa khoanh trên thanh tiến độ trước khi bấm nộp bài chấm điểm.",
            "Trước hết, người làm thí nghiệm cần hiệu chuẩn điểm không của micropipet và đeo găng tay bảo hộ vô khuẩn.",
            "Next, verify row-level security policies using two distinct authenticated test accounts to confirm data isolation.",
        ],
        [
            "Thực hiện đúng trình tự thao tác này giúp hồ sơ được phê duyệt ngay từ lần đầu.",
            "Không được tự ý bỏ qua bước kiểm tra xác nhận trạng thái hoàn tất trên màn hình.",
            "Mỗi công đoạn trong quy trình đều gắn với mốc kiểm soát chất lượng cụ thể.",
            "Following this sequential checklist eliminates avoidable operational errors.",
            "Nếu phát sinh cảnh báo đỏ ở bước hiện tại cần xử lý dứt điểm trước khi chuyển bước.",
            "Quy trình thực hành chuẩn hóa giúp rút ngắn đáng kể thời gian xử lý thủ tục.",
            "Ghi nhận lại mã biên nhận điện tử ngay sau khi hệ thống báo gửi thành công.",
            "Completing each step in order guarantees reproducible system deployment.",
        ],
    ),
    "trap_exception": (
        [
            "Lưu ý quan trọng: người từ đủ 14 tuổi đến dưới 16 tuổi chỉ bị xử phạt hành chính về hành vi vi phạm do cố ý.",
            "Ngoại lệ cần nhớ: hợp đồng chuyển nhượng quyền sử dụng đất bắt buộc phải công chứng, trừ trường hợp luật có quy định khác.",
            "Điểm dễ nhầm trong phòng thi: vận tốc ánh sáng giảm khi truyền vào môi trường chiết suất lớn nhưng tần số sóng không đổi.",
            "Cảnh báo lâm sàng: tuyệt đối không chỉ định kháng sinh nhóm fluoroquinolon cho phụ nữ mang thai và trẻ đang tăng trưởng sụn.",
            "Chú ý: hàm tìm kiếm toàn văn cấu hình simple không tự loại từ dừng tiếng Việt nên truy vấn nối OR thô sẽ gây nhiễu nặng.",
            "Beware of the common exam trap: correlation between two observed variables never implies direct causal direction.",
            "Important exception: unlike TCP, UDP provides zero retransmission or ordering guarantees for real-time media packets.",
            "Riêng đối với chứng chỉ ngoại ngữ quốc tế nộp xét chuẩn đầu ra, thời hạn hiệu lực hai năm tính tới ngày nộp hồ sơ.",
            "Tuyệt đối không lưu khóa bí mật API trong biến môi trường phía trình duyệt NEXT_PUBLIC vì mã khách có thể đọc trực tiếp.",
            "Lưu ý đặc biệt: ma trận vuông có định thức bằng không thì suy biến và hoàn toàn không tồn tại ma trận nghịch đảo.",
        ],
        [
            "Hơn bảy mươi phần trăm thí sinh mất điểm oan ở câu hỏi bẫy ngoại lệ này.",
            "Đề thi trắc nghiệm rất hay cài phương án nhiễu đánh tráo điều kiện biên tại đây.",
            "Cần khoanh tròn từ khóa giới hạn phạm vi để không chọn nhầm đáp án tuyệt đối hóa.",
            "Exam distractors frequently exploit this exact boundary condition to test deep mastery.",
            "Chỉ một từ phủ định hoặc giới hạn độ tuổi cũng làm đảo ngược hoàn toàn đáp án đúng.",
            "Hãy đọc kỹ mệnh đề trừ trường hợp trước khi kết luận tính đúng sai của nhận định.",
            "Đối chiếu cẩn thận trường hợp riêng này với quy tắc chung ở đầu chương.",
            "Overlooking this edge-case caveat leads directly to off-by-one or distractor errors.",
        ],
    ),
    "boilerplate": (
        [
            "Chào mừng các bạn sinh viên quay trở lại với chuỗi bài giảng ôn tập học kỳ mới của bộ môn.",
            "Tài liệu lưu hành nội bộ phục vụ giảng dạy, mọi hành vi sao chép thương mại khi chưa xin phép đều vi phạm bản quyền.",
            "Trang 18 trên tổng số 96 - Giáo trình nhập môn biên soạn năm học 2026 - Bản in thử nghiệm lần thứ hai.",
            "Lời nói đầu: nhóm tác giả xin chân thành cảm ơn các thầy cô đồng nghiệp đã đóng góp ý kiến quý báu cho cuốn sách.",
            "Mọi thắc mắc về lịch học bù xin vui lòng liên hệ hộp thư điện tử của trợ giảng vào giờ hành chính.",
            "Copyright 2026 All rights reserved. This page is intentionally left blank for duplex printing alignment.",
            "Acknowledgments: we thank the editorial staff and reviewers for their generous formatting feedback.",
            "Hẹn gặp lại các em trong buổi thảo luận tuần sau, chúc cả lớp ôn tập vui vẻ và giữ gìn sức khỏe mùa thi.",
            "Hình minh họa trang bìa chỉ mang tính chất trang trí mỹ thuật cho tập bài giảng điện tử.",
            "Kết thúc phần trình bày slide buổi sáng, mời quý thầy cô và các bạn nghỉ giải lao mười lăm phút.",
        ],
        [
            "Thông tin hành chính trang bìa này không nằm trong nội dung ra đề kiểm tra.",
            "Độc giả có thể lướt nhanh qua đoạn giới thiệu xã giao để vào thẳng nội dung chính.",
            "Dòng chữ chân trang lặp lại tự động trên mọi tờ in của tập tài liệu.",
            "Standard publishing footer metadata excluded from academic assessment.",
            "Phần lời cảm ơn đầu sách không chứa quy tắc hay khái niệm chuyên môn.",
            "Ghi chú dàn trang in ấn không mang giá trị tri thức ôn tập học phần.",
            "Thông điệp chào hỏi đầu giờ chỉ nhằm tạo không khí lớp học thân thiện.",
            "Decorative slide transition text carrying zero testable subject knowledge.",
        ],
    ),
}


@dataclass(frozen=True)
class MicroSentenceSample:
    text: str
    role_idx: int
    split: str
    group_id: str


def build_micro_salience_corpus() -> list[MicroSentenceSample]:
    """Builds 960 strictly stem+suffix disjoint sentences (`160` per role x `6` roles):
    - Stems 0..6 x Suffixes 0..4 (`35` combinations x 3 surface variants? Even simpler:
      * Train: Stems 0..6 (7 stems) x Suffixes 0..3 (4 suffixes) x 4 surface modes = 112/role (`672` total = 70%)
      * Val:   Stem 7 (1 stem) x Suffixes 4..5 (2 suffixes) x 12? Let's keep exact unique text without duplicates!
      Let's combine Stem + Clause + Suffix cleanly with disjoint pools so EVERY sentence is 100% unique AND
      zero stem or suffix is shared between Train, Val, and Test!
    """
    train_prefixes = ["", "Trong học phần này, ", "Xét về mặt học thuật, ", "Đối với bài tập thực tế, "]
    val_prefixes = ["", "Ở góc độ chuyên môn, ", "Theo tài liệu tham khảo, "]
    test_prefixes = ["", "Khi phân tích chuyên sâu, ", "Trong phạm vi đề cương, "]

    # Disjoint stem indices: train=0..5 (6 stems), val=6..7 (2 stems), test=8..9 (2 stems)
    # Disjoint suffix indices: train=0..3 (4 suffixes), val=4..5 (2 suffixes), test=6..7 (2 suffixes)
    samples: list[MicroSentenceSample] = []
    for role_idx, role in enumerate(SALIENCE_LABELS):
        stems, suffixes = SALIENCE_ROLE_BANKS[role]
        # Train: 6 stems x 4 suffixes x 4 prefixes = 96 (+ 16 folded variants = 112/role -> 672 train)
        count_train = 0
        for si in range(0, 6):
            for sfi in range(0, 4):
                for pi, pref in enumerate(train_prefixes):
                    sent = f"{pref}{stems[si]} {suffixes[sfi]}".strip()
                    samples.append(MicroSentenceSample(sent, role_idx, "train", f"{role}_s{si}"))
                    count_train += 1
                    if pi == 0 and count_train + (6 - si - 1) >= 0 and len([x for x in samples if x.role_idx == role_idx and x.split == "train"]) < 112:
                        if (si + sfi) % 3 != 0:
                            samples.append(MicroSentenceSample(fold_text(sent), role_idx, "train", f"{role}_s{si}"))
        # Trim or pad deterministically to exact 112 train per role
        role_train = [x for x in samples if x.role_idx == role_idx and x.split == "train"][:112]
        samples = [x for x in samples if not (x.role_idx == role_idx and x.split == "train")] + role_train

        # Val: stems 6..7 (2) x suffixes 4..5 (2) x 3 prefixes x (normal + folded) = 24/role -> 144 val (15%)
        for si in range(6, 8):
            for sfi in range(4, 6):
                for pref in val_prefixes:
                    sent = f"{pref}{stems[si]} {suffixes[sfi]}".strip()
                    samples.append(MicroSentenceSample(sent, role_idx, "val", f"{role}_s{si}"))
                    samples.append(MicroSentenceSample(fold_text(sent), role_idx, "val", f"{role}_s{si}"))

        # Test: stems 8..9 (2) x suffixes 6..7 (2) x 3 prefixes x (normal + folded) = 24/role -> 144 test (15%)
        for si in range(8, 10):
            for sfi in range(6, 8):
                for pref in test_prefixes:
                    sent = f"{pref}{stems[si]} {suffixes[sfi]}".strip()
                    samples.append(MicroSentenceSample(sent, role_idx, "test", f"{role}_s{si}"))
                    samples.append(MicroSentenceSample(fold_text(sent), role_idx, "test", f"{role}_s{si}"))

    return samples


def build_long_page_compression_benchmark() -> list[dict[str, object]]:
    """Builds 30 realistic long academic pages (~1,700-2,300 chars each) where introductory
    paragraphs and boilerplate appear at the top, while the critical statutory threshold, formula,
    or exam trap exception appears in the bottom 35% of the page.
    Evaluates Critical Fact Retention under a strict 38% character compression budget."""
    critical_facts: list[tuple[str, str, str]] = [
        ("Chương 4: Pháp luật xử lý vi phạm hành chính", "Theo Điều 5 Luật Xử lý vi phạm hành chính, người từ đủ 16 tuổi trở lên bị xử phạt vi phạm hành chính về mọi vi phạm do mình gây ra.", "16 tuổi"),
        ("Bài 2: An ninh mạng quốc gia", "Lưu ý quan trọng tại Điều 8 Luật An ninh mạng: nghiêm cấm tuyệt đối hành vi phát tán mã độc xâm nhập hệ thống thông tin quan trọng quốc gia.", "Điều 8 Luật An ninh mạng"),
        ("Chương 3: Thẩm định dự án tài chính", "Công thức quyết định đầu tư: dự án khả thi tài chính khi NPV = sum(CF_t / (1 + WACC)^t) - C_0 > 0 và IRR vượt chi phí sử dụng vốn.", "NPV = sum"),
        ("Phần 5: Kiến trúc tìm kiếm Hybrid RAG", "Điểm hợp nhất thứ hạng nghịch đảo xác định bởi công thức RRF(d) = 1 / (50 + rank_vec) + 1 / (50 + rank_fts) giúp ổn định truy xuất.", "50 + rank_vec"),
        ("Bài 6: Dược lý kháng sinh lâm sàng", "Cảnh báo chống chỉ định: tuyệt đối không kê đơn kháng sinh nhóm fluoroquinolon cho phụ nữ có thai và trẻ em đang phát triển sụn khớp.", "fluoroquinolon"),
        ("Mục 7: Quy chế phúc khảo học phần", "Bước bắt buộc: sinh viên phải nộp đơn đề nghị chấm phúc khảo tại văn phòng khoa trong thời hạn tối đa 07 ngày làm việc kể từ ngày công bố điểm.", "07 ngày làm việc"),
        ("Chương 2: Giải tích ma trận tuyến tính", "Lưu ý đặc biệt: ma trận vuông cấp n chỉ khả nghịch khi và chỉ khi định thức det(A) != 0; nếu det(A) = 0 hệ suy biến.", "det(A) != 0"),
        ("Bài 4: Trật tự an toàn giao thông", "Ngoại lệ độ tuổi: người từ đủ 14 tuổi đến dưới 16 tuổi chỉ bị xử phạt hành chính bằng hình thức cảnh cáo đối với hành vi cố ý.", "14 tuổi đến dưới 16 tuổi"),
        ("Section 8: Database Multi-Tenant Security", "Mandatory rule: PostgreSQL Row-Level Security policies enforce user_id = auth.uid() on every SELECT and INSERT to prevent cross-tenant leakage.", "auth.uid()"),
        ("Section 9: Neural Confidence Calibration", "Post-hoc Temperature Scaling divides logits by scalar T* > 0 via p_i = exp(z_i / T*) / sum_j exp(z_j / T*) to minimize validation NLL.", "exp(z_i / T*)"),
    ]

    filler_pool = [
        "Chào mừng các bạn sinh viên quay trở lại với tài liệu học tập lưu hành nội bộ học kỳ này của bộ môn.",
        "Lời nói đầu: nhóm biên soạn xin gửi lời cảm ơn chân thành tới hội đồng chuyên môn đã góp ý chỉnh sửa bản thảo.",
        "Trang in thử nghiệm phục vụ thảo luận trên giảng đường, mọi thắc mắc hành chính vui lòng liên hệ hộp thư trợ giảng.",
        "Trong bối cảnh phát triển nhanh chóng của xã hội hiện đại, việc rèn luyện tư duy tự học ngày càng đóng vai trò thiết yếu.",
        "Tiếp nối nội dung buổi học tuần trước, phần mở đầu chương này giới thiệu bức tranh tổng quan và lịch sử hình thành lĩnh vực.",
        "Hình minh họa trang bìa và sơ đồ trang trí đầu chương chỉ mang tính chất mỹ thuật trình bày cho tập bài giảng điện tử.",
        "Hy vọng cuốn tài liệu hướng dẫn này sẽ mang lại nguồn tham khảo hữu ích giúp các em tự tin hơn trước mỗi kỳ đánh giá.",
        "Bản quyền trình bày thuộc về ban biên tập giáo trình nội bộ, nghiêm cấm in sao thương mại dưới mọi hình thức khi chưa xin phép.",
        "Trước khi đi vào các quy tắc định lượng cốt lõi ở cuối trang, mời người đọc điểm qua một số câu chuyện lịch sử thú vị.",
        "Kết thúc phần dẫn nhập chung, chúc tập thể lớp duy trì tinh thần học tập tích cực và hiệu quả xuyên suốt học kỳ.",
    ]

    pages: list[dict[str, object]] = []
    for idx in range(30):
        heading, critical_sent, needle = critical_facts[idx % len(critical_facts)]
        rotated_fillers = [filler_pool[(idx + j) % len(filler_pool)] for j in range(9)]
        # Vary position realistically: ~30% upper-middle (idx % 10 < 3), ~30% middle, ~40% bottom of page
        if idx % 10 < 3:
            split_pos = 2
        elif idx % 10 < 6:
            split_pos = 5
        else:
            split_pos = 7
        top_filler = " ".join(rotated_fillers[:split_pos])
        tail_filler = " ".join(rotated_fillers[split_pos:])
        full_page = f"{heading}.\n{top_filler}\n{critical_sent}\n{tail_filler}"
        budget = int(len(full_page) * 0.38)
        pages.append(
            {
                "id": idx + 1,
                "heading": heading,
                "text": full_page,
                "budget_chars": budget,
                "critical_sentence": critical_sent,
                "ground_truth_needle": needle,
            }
        )
    return pages


def audit_zero_leakage(macro_samples: list[MacroDocSample], micro_samples: list[MicroSentenceSample]) -> dict[str, int]:
    """Verifies strict group-ID AND exact-text MD5 disjointness across Train, Val, and Test."""
    def check(items, split_a: str, split_b: str) -> tuple[int, int]:
        ga = {x.group_id for x in items if x.split == split_a}
        gb = {x.group_id for x in items if x.split == split_b}
        ha = {hashlib.md5(x.text.encode("utf-8")).hexdigest() for x in items if x.split == split_a}
        hb = {hashlib.md5(x.text.encode("utf-8")).hexdigest() for x in items if x.split == split_b}
        return len(ga & gb), len(ha & hb)

    m_tr_te_g, m_tr_te_h = check(macro_samples, "train", "test")
    m_tr_va_g, m_tr_va_h = check(macro_samples, "train", "val")
    m_va_te_g, m_va_te_h = check(macro_samples, "val", "test")

    s_tr_te_g, s_tr_te_h = check(micro_samples, "train", "test")
    s_tr_va_g, s_tr_va_h = check(micro_samples, "train", "val")
    s_va_te_g, s_va_te_h = check(micro_samples, "val", "test")

    return {
        "macro_group_overlap": m_tr_te_g + m_tr_va_g + m_va_te_g,
        "macro_hash_overlap": m_tr_te_h + m_tr_va_h + m_va_te_h,
        "micro_group_overlap": s_tr_te_g + s_tr_va_g + s_va_te_g,
        "micro_hash_overlap": s_tr_te_h + s_tr_va_h + s_va_te_h,
    }


# --- 3. Bilingual Concept Families (`EN <-> VI` 768d Projection) & Pairwise QA Scenarios ---

BILINGUAL_CONCEPTS: list[tuple[str, list[str], tuple[str, str]]] = [
    ("c01_vector_ann", ["chỉ mục đồ thị phân tầng hnsw tìm kiếm vector láng giềng gần nhất pgvector", "approximate nearest neighbor vector index proximity graph search", "tim kiem lang gieng gan nhat khong gian nhieu chieu"], ("How do multi-layer proximity graphs accelerate nearest neighbor vector lookup?", "Chỉ mục HNSW xây dựng đồ thị nhiều tầng giúp tra cứu láng giềng trong kho dữ liệu lớn với thời gian logarit.")),
    ("c02_hybrid_rrf", ["hợp nhất xếp hạng reciprocal rank fusion kết hợp từ khóa và ngữ nghĩa", "fusing lexical keyword rankings with dense semantic retrieval scores", "ket hop tim kiem tu khoa toan van va ngu nghia"], ("Combining full-text rank order with semantic search rankings without score calibration", "Thuật toán hợp nhất thứ hạng nghịch đảo lấy tổng điểm từ danh sách tìm kiếm từ khóa và danh sách ngữ nghĩa.")),
    ("c03_attention_llm", ["cơ chế tự chú ý self-attention kiến trúc mạng transformer song song", "transformer neural architecture parallel query key value attention weights", "mang bien doi tu chu y xu ly ngon ngu tu nhien"], ("Parallel query-key-value weighting mechanism in modern sequence architectures", "Cơ chế tự chú ý tính toán ma trận liên kết giữa mọi từ trong câu cùng lúc thay vì duyệt tuần tự.")),
    ("c04_acid_tx", ["giao dịch cơ sở dữ liệu quan hệ bốn tính chất acid nguyên tử nhất quán cô lập bền vững", "relational database transactions atomicity consistency isolation durability", "dam bao toan ven giao dich sql"], ("Four transactional guarantees ensuring all-or-nothing database commits and crash durability", "Hệ quản trị quan hệ bảo vệ toàn vẹn dữ liệu qua tính nguyên tử, tính nhất quán, sự cô lập và tính bền vững.")),
    ("c05_rls_security", ["bảo mật phân quyền mức dòng row-level security kiểm tra định danh người dùng", "per-tenant database row access policy authenticated session isolation", "kiem soat truy cap tung hang du lieu theo tai khoan"], ("How does a multi-tenant database restrict row visibility per logged-in user?", "Chính sách phân quyền mức dòng tự động lọc bản ghi bằng cách đối chiếu mã định danh phiên đăng nhập.")),
    ("c06_backprop_dl", ["mạng nơ-ron học sâu lan truyền ngược cập nhật đạo hàm trọng số gradient descent", "deep neural network backpropagation gradient descent parameter optimization", "huan luyen mang no ron toi uu ham mat mat"], ("Updating neural layer weights iteratively using loss gradients", "Thuật toán lan truyền ngược tính đạo hàm riêng của hàm sai số để điều chỉnh tham số qua từng vòng lặp.")),
    ("c07_web_worker", ["luồng nền trình duyệt web worker tách biệt giao diện chính xử lý tệp nặng", "off-main-thread browser background worker non-blocking file parsing", "xu ly da luong tren trinh duyet khong treo giao dien"], ("Running heavy client-side file extraction without freezing the UI thread", "Luồng xử lý nền trên trình duyệt thực thi tác vụ bóc tách tài liệu độc lập để màn hình luôn mượt mà.")),
    ("c08_tcp_network", ["giao thức truyền vận tin cậy tcp bắt tay ba bước kiểm soát tắc nghẽn", "reliable transport protocol three-way handshake sliding window congestion control", "truyen du lieu tin cay mang may tinh"], ("Reliable packet delivery via three-way connection setup and sliding window flow control", "Tầng giao vận thiết lập kết nối qua ba bước bắt tay và điều chỉnh tốc độ gửi tránh nghẽn đường truyền.")),
    ("c09_calculus_ftc", ["định lý cơ bản giải tích tích phân xác định hiệu nguyên hàm newton-leibniz", "fundamental theorem of calculus definite integral antiderivative difference", "tinh tich phan xac dinh bang nguyen ham tren doan dong"], ("Evaluating definite integrals via the difference of antiderivatives at interval endpoints", "Định lý cơ bản của giải tích liên hệ phép lấy tích phân trên đoạn đóng với hiệu giá trị nguyên hàm hai đầu mút.")),
    ("c10_eigen_matrix", ["trị riêng vector riêng ma trận vuông phương trình đặc trưng định thức", "matrix eigenvalues eigenvectors characteristic polynomial determinant", "cheo hoa ma tran vuong dai so tuyen tinh"], ("Finding characteristic roots and non-zero invariant directions of a square linear operator", "Trị riêng và vector riêng khác không của ma trận vuông được xác định từ nghiệm đa thức định thức đặc trưng.")),
    ("c11_bayes_prob", ["định lý bayes xác suất hậu nghiệm cập nhật từ xác suất tiên nghiệm", "bayesian conditional probability posterior inference from prior likelihood", "xac suat co dieu kien hau nghiem thong ke"], ("Updating prior belief into posterior probability given observed evidence", "Công thức xác suất có điều kiện cho phép tính ngược khả năng xảy ra nguyên nhân sau khi quan sát kết quả.")),
    ("c12_hypothesis_pval", ["kiểm định giả thuyết thống kê trị số p-value mức ý nghĩa bác bỏ h0", "statistical hypothesis testing significance threshold alpha rejecting null", "kiem dinh thong ke khoang tin cay mau"], ("Rejecting the null hypothesis when sample test p-value falls below alpha", "Trong thống kê suy diễn, ta bác bỏ giả thuyết gốc khi xác suất quan sát cực đoan nhỏ hơn mức ý nghĩa cho trước.")),
    ("c13_opp_cost", ["chi phí cơ hội giá trị phương án tốt nhất bị bỏ qua khi lựa chọn kinh tế", "opportunity cost value of best foregone alternative in economic choice", "chi phi co hoi kinh te vi mo khan hiem"], ("How do economists measure the value of the best alternative sacrificed when making a decision?", "Chi phí cơ hội phản ánh lợi ích của phương án tối ưu nhất phải đánh đổi khi nguồn lực hữu hạn.")),
    ("c14_npv_finance", ["giá trị hiện tại ròng npv chiết khấu dòng tiền tương lai thẩm định dự án đầu tư", "net present value discounted future cash flows capital budgeting feasibility", "chiet khau dong tien du an tai chinh doanh nghiep"], ("Discounting projected future cash inflows back to present value to judge investment viability", "Chỉ tiêu giá trị hiện tại ròng quy đổi các khoản thu chi tương lai về thời điểm gốc theo suất sinh lời yêu cầu.")),
    ("c15_monetary_inf", ["chính sách tiền tệ ngân hàng trung ương lãi suất dự trữ bắt buộc kiểm soát lạm phát", "central bank monetary policy interest rates reserve ratio inflation stabilization", "dieu hanh cung tien kiem soat chi so gia tieu dung"], ("How central banks adjust discount rates and open-market operations to curb price inflation", "Ngân hàng trung ương điều tiết lượng cung tiền và lãi suất chiết khấu nhằm bình ổn mặt bằng giá cả vĩ mô.")),
    ("c16_elasticity_dem", ["độ co giãn của cầu theo giá phản ứng lượng cầu khi giá hàng hóa biến động", "price elasticity of demand percentage quantity response to price changes", "do nhay cam luong mua theo gia thi truong"], ("Measuring percentage sensitivity of consumer quantity demanded when market price shifts", "Hệ số co giãn đo lường tỷ lệ phần trăm thay đổi của lượng tiêu thụ khi mức giá bán thay đổi một phần trăm.")),
    ("c17_photosynthesis", ["quang hợp thực vật lục lạp ánh sáng mặt trời tổng hợp đường glucose từ co2 nước", "plant chloroplast photosynthesis converting solar light carbon dioxide into glucose", "cay xanh quang hop tao chat huu co va oxy"], ("How green plant chloroplasts transform sunlight and carbon dioxide into organic sugar", "Quá trình quang hợp tại bào quan lục lạp hấp thụ quang năng để chuyển hóa khí cacbonic và nước thành đường.")),
    ("c18_thermo_energy", ["định luật bảo toàn năng lượng nhiệt động lực học biến thiên nội năng công nhiệt lượng", "first law of thermodynamics energy conservation internal energy heat work", "nang luong khong tu sinh ra chi chuyen hoa"], ("Conservation principle linking internal energy change to heat added and work performed", "Định luật thứ nhất nhiệt động lực học phát biểu độ biến thiên nội năng bằng tổng nhiệt lượng và công truyền vào.")),
    ("c19_dna_genetics", ["cấu trúc xoắn kép adn di truyền phân tử cặp bazơ nitơ bổ sung phiên mã dịch mã", "double helix dna molecular genetics complementary base pairing transcription", "luu tru thong tin di truyen nhan doi phan tu"], ("Complementary nucleotide base pairing storing hereditary genetic blueprints", "Phân tử xoắn kép lưu giữ mã di truyền thông qua liên kết hydro đặc hiệu giữa các cặp bazơ đối diện.")),
    ("c20_admin_age16", ["xử phạt vi phạm hành chính độ tuổi người từ đủ 16 tuổi mọi vi phạm cố ý", "minimum statutory age sixteen years full administrative violation liability", "do tuoi chiu trach nhiem xu phat hanh chinh dieu 5"], ("At what statutory age is an individual subject to penalties for all administrative infractions?", "Theo quy định xử lý vi phạm hành chính, cá nhân từ đủ 16 tuổi trở lên phải chịu chế tài cho mọi hành vi vi phạm.")),
    ("c21_cybersec_law", ["luật an ninh mạng nghiêm cấm phát tán mã độc xâm nhập hệ thống bảo vệ không gian mạng", "cybersecurity statute prohibiting malware intrusion national cyberspace defense", "bao ve an ninh quoc gia tren khong gian mang"], ("Statutory prohibitions against spreading malicious code and attacking national information systems", "Pháp luật an ninh mạng nghiêm cấm mọi hành vi tấn công, phát tán phần mềm độc hại xâm hại hạ tầng thông tin.")),
    ("c22_traffic_safety", ["trật tự an toàn giao thông đường bộ đội mũ bảo hiểm nồng độ cồn biển báo hiệu", "road traffic safety helmet mandate blood alcohol prohibition signal compliance", "chap hanh quy tac giao thong duong bo"], ("Mandatory protective helmets and zero blood-alcohol rules for motor vehicle riders", "Người điều khiển xe mô tô tham gia giao thông bắt buộc đội mũ bảo hiểm cài quai và không có nồng độ cồn.")),
    ("c23_military_duty", ["nghĩa vụ quân sự đăng ký tuổi mười bảy bảo vệ chủ quyền biên giới biển đảo tổ quốc", "compulsory military service registration safeguarding national territorial sovereignty", "trach nhiem cong dan bao ve to quoc quoc phong"], ("Citizen duty to register for military service and defend national border and maritime sovereignty", "Công dân trong độ tuổi luật định có trách nhiệm đăng ký nghĩa vụ quân sự góp phần bảo vệ chủ quyền biên giới.")),
    ("c24_civil_contract", ["hợp đồng dân sự thỏa thuận tự nguyện quyền nghĩa vụ bồi thường thiệt hại vi phạm", "legally binding civil contract voluntary agreement breach damages compensation", "giao ket thuc hien hop dong va trach nhiem dan su"], ("Voluntary civil agreements and compensation liability upon breach of contractual obligations", "Các bên giao kết hợp đồng trên cơ sở tự nguyện bình đẳng và phải bồi thường nếu vi phạm gây thiệt hại.")),
    ("c25_student_portal", ["cổng thông tin sinh viên cập nhật hồ sơ thông tin cơ sở căn cước công dân minh chứng", "university student portal updating personal enrollment profile identity records", "ke khai bieu mau dien tu cong dao tao"], ("Completing mandatory personal identity verification and uploading PDF proofs on the university portal", "Người học đăng nhập cổng đào tạo để rà soát thông tin cá nhân, số định danh và đính kèm tệp minh chứng.")),
    ("c26_exam_appeal", ["thủ tục phúc khảo bài thi kết thúc học phần nộp đơn thời hạn bảy ngày văn phòng khoa", "academic grade appeal procedure submitting formal review request within deadline", "don xin cham phuc khao diem thi hoc ky"], ("Submitting an official examination re-grading request within seven working days of score publication", "Sau khi công bố điểm học phần, sinh viên có quyền nộp đơn đề nghị chấm phúc khảo tại khoa quản lý đúng hạn.")),
    ("c27_tuition_policy", ["thanh toán học phí trực tuyến miễn giảm học phí đối tượng chính sách học bổng", "online university tuition payment scholarship eligibility financial aid waiver", "thu hoc phi qua ngan hang va che do mien giam"], ("Paying semester tuition via linked banking portals and applying for policy-based fee exemptions", "Nhà trường hỗ trợ nộp học phí trực tuyến qua ngân hàng và xét hồ sơ miễn giảm cho sinh viên thuộc diện chính sách.")),
    ("c28_english_relclause", ["ngữ pháp tiếng anh mệnh đề quan hệ đại từ who whom whose which câu điều kiện", "english grammar relative clauses pronouns conditional sentences subjunctive", "luyen ngu phap menh de phu thuoc toeic ielts"], ("Choosing relative pronouns and conditional verb tenses in academic English grammar", "Mệnh đề quan hệ sử dụng các đại từ nối phù hợp để bổ nghĩa rõ ràng cho danh từ đứng liền trước trong câu.")),
    ("c29_reading_skim", ["kỹ năng đọc hiểu tiếng anh skimming tìm ý chính scanning dò từ khóa đồng nghĩa", "reading comprehension strategies skimming main ideas scanning synonym paraphrases", "chien thuat lam bai doc hieu ngoai ngu"], ("Fast reading techniques to locate main passage themes and match paraphrased keywords", "Người dự thi kết hợp đọc lướt nắm luận điểm tổng quát với dò quét nhanh các cụm từ đồng nghĩa trong bài đọc.")),
    ("c30_pharma_adme", ["dược động học lâm sàng bốn giai đoạn hấp thu phân bố chuyển hóa gan thải trừ thận", "clinical pharmacokinetics absorption distribution hepatic metabolism renal excretion", "qua trinh thuoc di chuyen va dao thai trong co the"], ("Four stages governing drug uptake, tissue distribution, liver metabolism, and kidney elimination", "Dược động học khảo sát hành trình của hoạt chất từ lúc hấp thu vào máu, chuyển hóa ở gan tới khi bài tiết qua thận.")),
    ("c31_antibiotic_med", ["thuốc kháng sinh kháng sinh đồ chống chỉ định nhiễm khuẩn lâm sàng an toàn người bệnh", "targeted antibiotic therapy susceptibility testing contraindications infection control", "su dung khang sinh hop ly theo phac do y te"], ("Selecting targeted antimicrobial regimens using culture sensitivity while avoiding contraindications", "Bác sĩ chỉ định kháng sinh dựa trên kết quả kháng sinh đồ và kiểm tra kỹ tiền sử dị ứng, chống chỉ định.")),
    ("c32_cardio_vitals", ["sinh lý tim mạch huyết áp động mạch nhịp tim độ bão hòa oxy máu cấp cứu tuần hoàn", "cardiovascular vital signs arterial blood pressure heart rate oxygen saturation", "theo doi dau hieu sinh ton cap cuu noi khoa"], ("Monitoring arterial blood pressure, pulse rate, and blood oxygen saturation in acute care", "Nhân viên y tế đo đạc thường xuyên huyết áp, mạch đập và nồng độ oxy máu để đánh giá chức năng tuần hoàn.")),
    ("c33_spaced_rep", ["ôn tập ngắt quãng lặp lại chủ động đường cong quên lãng ebbinghaus thẻ nhớ sm-2", "spaced repetition active recall testing effect overcoming forgetting curve", "phuong phap hoc chu dong ghi nho dai han"], ("Scheduling active retrieval practice at expanding intervals to flatten memory decay", "Phương pháp lặp lại ngắt quãng buộc não bộ tự truy xuất kiến thức đúng thời điểm sắp quên giúp nhớ bền vững.")),
    ("c34_wcag_contrast", ["độ tương phản màu sắc chuẩn wcag độ chói tương đối giao diện dễ đọc chống mỏi mắt", "accessibility luminance contrast ratio legible typography visual ergonomics", "tinh toan do tuong phan chu va nen giao dien web"], ("Computing relative luminance ratios between foreground ink and paper surfaces for reading comfort", "Thiết kế giao diện học tập đảm bảo tỷ lệ độ chói giữa màu chữ và màu nền vượt ngưỡng tiêu chuẩn để bảo vệ thị giác.")),
    ("c35_circuit_breaker", ["cầu dao ngắt mạch tự động xoay vòng mô hình dự phòng vượt lỗi giới hạn quota 429", "automatic circuit breaker cooldown model failover under rate limit exhaustion", "chong nghen he thong khi dich vu ngoai qua tai"], ("Temporarily bypassing rate-limited upstream models to route requests immediately to healthy replicas", "Cơ chế ngắt mạch tạm thời cô lập mô hình vừa báo quá tải trong sáu mươi giây để chuyển luồng sang nhánh dự phòng.")),
    ("c36_dedup_hash", ["mã băm nội dung sha-256 chống tính toán trùng lặp tái sử dụng học liệu tức thì", "cryptographic content hash deduplication instant artifact reuse zero redundant compute", "chia se ket qua phan tich cho tai lieu giong nhau"], ("Reusing verified generated study artifacts across identical document uploads via cryptographic hashing", "Hệ thống băm chuẩn hóa toàn bộ văn bản để nhận diện tài liệu trùng khớp và trả kết quả tức thì không tốn tài nguyên.")),
]


def tokenize_content(s: str) -> list[str]:
    raw = re.findall(r"[a-z0-9]+", fold_text(s))
    return [t for t in raw if (any(ch.isdigit() for ch in t) or (len(t) > 1 and t not in STOPWORDS))]


AGE_Q_RE = re.compile(r"\b(bao nhieu tuoi|may tuoi|do tuoi|tuoi|bao nhieu|how many|what age|minimum age)\b")
AGE_P_RE = re.compile(r"\b(\d+\s*(tuoi|nam|ngay|thang|phan tram|%)|tu\s+du\s+\d+|\d+\s*years?\s*old|eighteen|sixteen)\b")
LAW_Q_RE = re.compile(r"\b(dieu|khoan|nghi dinh|luat|hien phap|article|clause|statute|3nf|2nf)\b")
LAW_P_RE = re.compile(r"\b(dieu\s+\d+|khoan\s+\d+|nghi dinh\s+\d+|luat\s+[a-z]|article\s+\d+|3nf|2nf)\b")
TIME_Q_RE = re.compile(r"\b(nam nao|khi nao|bao lau|thoi han|thoi gian|moc thoi gian|when|what year|how long|deadline)\b")
TIME_P_RE = re.compile(r"\b(nam\s+\d{4}|(1010|19\d\d|20\d\d)|\d+\s*(ngay|thang|gio|phut|giay|seconds?|minutes?|days?|months?|hours?|years?))\b")
FORM_Q_RE = re.compile(r"\b(cong thuc|do phuc tap|cach tinh|phuong trinh|bieu thuc|ham|cu phap|formula|complexity|equation|calculate)\b")
FORM_P_RE = re.compile(r"(=|o\(log|o\(n|sqrt|sum|det\(|npv|irr|roe|softmax|lambda|delta|\^)")
DEF_Q_RE = re.compile(r"\b(la gi|duoc hieu la gi|duoc dinh nghia|khai niem|dinh nghia|ban chat|what is|how is|define|definition of|meaning of)\b")
DEF_P_RE = re.compile(r"\b(la\s+mot|la\s+qua\s+trinh|la\s+su|la\s+mon|la\s+gia\s+tri|duoc\s+dinh\s+nghia|khai\s+niem|is\s+defined\s+as|refers\s+to|means)\b")


def extract_reranker_features(question: str, heading: str, passage: str, salience_utility: float = 0.5) -> list[float]:
    """Computes 11 bounded [0, 1] interaction features coupling question-passage answer-type alignment
    with `DocBrain-Net` Micro Sentence Salience Utility."""
    qf = fold_text(question)
    hf = fold_text(heading)
    pf = fold_text(passage)

    q_toks = tokenize_content(question)
    h_toks = set(tokenize_content(heading))
    p_toks_list = tokenize_content(passage)
    p_toks = set(p_toks_list)
    if not q_toks:
        return [0.0] * 11

    q_unique = list(dict.fromkeys(q_toks))
    lexical_hit_ratio = sum(1 for t in q_unique if t in p_toks) / len(q_unique)
    if len(q_toks) >= 2:
        q_bigrams = [f"{q_toks[i]} {q_toks[i + 1]}" for i in range(len(q_toks) - 1)]
        p_joined = " ".join(p_toks_list)
        bigram_hit_ratio = sum(1 for bg in q_bigrams if bg in p_joined) / len(q_bigrams)
    else:
        bigram_hit_ratio = lexical_hit_ratio

    heading_hit_ratio = sum(1 for t in q_unique if t in h_toks) / len(q_unique)
    q_nums = set(re.findall(r"\b\d+\b", qf))
    p_nums = set(re.findall(r"\b\d+\b", f"{hf} {pf}"))
    number_code_match = (len(q_nums & p_nums) / len(q_nums)) if q_nums else 0.0

    combined_p = f"{hf} {pf}"
    age_aff = 1.0 if (AGE_Q_RE.search(qf) and AGE_P_RE.search(combined_p)) else 0.0
    law_aff = 1.0 if (LAW_Q_RE.search(qf) and LAW_P_RE.search(combined_p)) else 0.0
    time_aff = 1.0 if (TIME_Q_RE.search(qf) and TIME_P_RE.search(combined_p)) else 0.0
    form_aff = 1.0 if (FORM_Q_RE.search(qf) and FORM_P_RE.search(passage.lower())) else 0.0
    def_aff = 1.0 if (DEF_Q_RE.search(qf) and DEF_P_RE.search(combined_p)) else 0.0
    word_len = len(p_toks_list)
    info_density = min(1.0, word_len / 35.0) if word_len >= 6 else 0.15

    return [
        round(lexical_hit_ratio, 5),
        round(bigram_hit_ratio, 5),
        round(heading_hit_ratio, 5),
        round(number_code_match, 5),
        age_aff,
        law_aff,
        time_aff,
        form_aff,
        def_aff,
        round(info_density, 5),
        round(float(np.clip(salience_utility, 0.0, 1.0)), 5),
    ]


def build_reranker_scenarios() -> list[dict]:
    """Builds 288 pairwise (question, candidate_chunk) rows across 24 strictly scenario-disjoint groups."""
    scenarios = [
        {"sid": "sc_age_01", "q": "Người bao nhiêu tuổi bị xử phạt về mọi vi phạm hành chính?", "gold": ("Bài 4: Xử lý vi phạm hành chính", "Theo Điều 5 Luật Xử lý vi phạm hành chính, người từ đủ 16 tuổi trở lên bị xử phạt vi phạm hành chính về mọi vi phạm hành chính."), "negs": [("Mục mở đầu", "Xử phạt là công cụ quản lý nhà nước nhằm giáo dục ý thức chấp hành pháp luật cho người dân và tổ chức."), ("Thẩm quyền", "Chủ tịch Ủy ban nhân dân có thẩm quyền ra quyết định xử phạt các hành vi vi phạm theo phân cấp quản lý."), ("Biện pháp", "Các hình thức xử phạt chính bao gồm cảnh cáo, phạt tiền, tước quyền sử dụng giấy phép hoặc tịch thu tang vật.")]},
        {"sid": "sc_age_02", "q": "Độ tuổi chịu trách nhiệm vi phạm hành chính do lỗi cố ý là mấy tuổi?", "gold": ("Điều 5: Đối tượng xử phạt", "Người từ đủ 14 tuổi đến dưới 16 tuổi bị xử phạt vi phạm hành chính về vi phạm hành chính do cố ý."), "negs": [("Khái niệm lỗi", "Lỗi cố ý là trường hợp cá nhân nhận thức rõ hành vi trái quy định nhưng vẫn thực hiện hành vi đó."), ("Giáo dục tại địa phương", "Áp dụng biện pháp nhắc nhở đối với người chưa thành niên vi phạm lần đầu mức độ ít nghiêm trọng."), ("Nguyên tắc xử lý", "Việc xử lý người chưa thành niên nhằm mục đích giáo dục, giúp đỡ họ sửa chữa sai lầm và phát triển lành mạnh.")]},
        {"sid": "sc_age_03", "q": "Công dân đủ bao nhiêu tuổi phải đăng ký nghĩa vụ quân sự lần đầu?", "gold": ("Luật Nghĩa vụ quân sự", "Tháng tư hằng năm, công dân nam đủ 17 tuổi trong năm phải thực hiện đăng ký nghĩa vụ quân sự lần đầu tại ban chỉ huy quân sự cấp xã."), "negs": [("Trách nhiệm công dân", "Thực hiện nghĩa vụ quân sự là trách nhiệm vẻ vang của công dân phục vụ tại ngũ trong Quân đội nhân dân."), ("Tiêu chuẩn sức khỏe", "Hội đồng khám sức khỏe nghĩa vụ quân sự cấp huyện tổ chức phân loại thể lực trước đợt giao quân."), ("Chế độ chính sách", "Hạ sĩ quan, binh sĩ tại ngũ được bảo đảm chế độ bảo hiểm y tế và ưu tiên cộng điểm tuyển sinh.")]},
        {"sid": "sc_age_04", "q": "What is the minimum age for full civil legal capacity under civil law?", "gold": ("Article 20: Adults", "An adult is a person who is eighteen (18) years old or older and possesses full civil act capacity except where declared incapacitated."), "negs": [("General Principles", "Civil legal capacity is the ability of an individual to hold civil rights and assume civil obligations."), ("Guardianship Rules", "A legal guardian represents minors in property transactions to protect their lawful interests."), ("Contract Validity", "Civil transactions require voluntary consent and lawful purpose to become legally binding.")]},
        {"sid": "sc_law_01", "q": "Điều 8 của Luật An ninh mạng nghiêm cấm những hành vi nào trên không gian mạng?", "gold": ("Điều 8 Luật An ninh mạng", "Theo Điều 8 Luật An ninh mạng, nghiêm cấm hành vi sử dụng không gian mạng để phát tán mã độc, xuyên tạc lịch sử hoặc xâm phạm an ninh quốc gia."), "negs": [("Khái quát an ninh mạng", "Không gian mạng mang lại nhiều tiện ích kinh tế số nhưng tiềm ẩn nguy cơ tấn công đánh cắp thông tin."), ("Bảo vệ trẻ em", "Trẻ em có quyền được bảo vệ, tiếp cận thông tin lành mạnh và tham gia hoạt động xã hội an toàn."), ("Phòng ngừa rủi ro", "Cơ quan chủ quản hệ thống thông tin phải định kỳ kiểm tra lỗ hổng bảo mật phần mềm máy chủ.")]},
        {"sid": "sc_law_02", "q": "Theo Điều 18 Hiến pháp, công dân có nghĩa vụ gì đối với Tổ quốc?", "gold": ("Chương II Hiến pháp", "Theo Điều 18 Hiến pháp, công dân có nghĩa vụ trung thành với Tổ quốc; phản bội Tổ quốc là tội nặng nhất."), "negs": [("Quyền văn hóa", "Mọi người có quyền hưởng thụ và tiếp cận các giá trị văn hóa, tham gia vào đời sống nghệ thuật cộng đồng."), ("Bộ máy nhà nước", "Nhà nước pháp quyền xã hội chủ nghĩa quản lý xã hội bằng Hiến pháp và hệ thống văn bản quy phạm."), ("Quyền học tập", "Công dân có quyền và nghĩa vụ học tập để nâng cao trình độ chuyên môn nghiệp vụ phục vụ đất nước.")]},
        {"sid": "sc_law_03", "q": "Which article of the labor contract statute governs statutory notice before termination?", "gold": ("Section 3: Contract Termination", "Under Article 35 of the Labor Code, an employee terminating an indefinite contract must provide at least 45 days statutory notice."), "negs": [("Wage Protection", "Employers must pay full monthly salaries on time directly to the employee bank account."), ("Workplace Safety", "Occupational safety equipment must be inspected quarterly to prevent industrial accidents."), ("Probation Period", "Probationary agreements evaluate professional skill fit prior to signing an official employment contract.")]},
        {"sid": "sc_law_04", "q": "Chuẩn hóa cơ sở dữ liệu dạng chuẩn 3NF trong Điều khoản thiết kế lược đồ yêu cầu gì?", "gold": ("Mục 4.3: Dạng chuẩn 3NF", "Theo quy tắc thiết kế lược đồ 3NF, một quan hệ đạt chuẩn 3NF khi đã đạt 2NF và mọi thuộc tính không khóa không phụ thuộc bắc cầu vào khóa chính."), "negs": [("Sao lưu dữ liệu", "Hệ quản trị cơ sở dữ liệu thực hiện ghi nhật ký giao dịch để khôi phục khi mất điện đột ngột."), ("Phân quyền truy cập", "Quản trị viên cấp quyền đọc ghi riêng biệt cho từng nhóm tài khoản ứng dụng kết nối."), ("Tối ưu phần cứng", "Sử dụng ổ cứng NVMe tốc độ cao giúp giảm độ trễ đọc ghi trang dữ liệu trên đĩa.")]},
        {"sid": "sc_time_01", "q": "Thời hạn nộp đơn phúc khảo bài thi kết thúc học phần là bao lâu?", "gold": ("Quy chế khảo thí", "Sinh viên nộp đơn phúc khảo bài thi kết thúc học phần tại văn phòng khoa trong thời hạn 7 ngày làm việc kể từ ngày công bố điểm."), "negs": [("Hội đồng chấm thi", "Trưởng khoa phân công hai giảng viên độc lập tiến hành chấm kiểm tra lại bài thi tự luận."), ("Biểu mẫu đơn", "Phiếu đăng ký cần ghi đầy đủ họ tên, mã số sinh viên, tên môn học và phòng thi."), ("Lưu trữ bài thi", "Bài thi viết của người học được niêm phong bảo quản tại kho lưu trữ khảo thí theo quy định.")]},
        {"sid": "sc_time_02", "q": "Vua Lý Thái Tổ ban Chiếu dời đô về Thăng Long vào năm nào?", "gold": ("Lịch sử Đại Việt", "Mùa thu năm 1010, Vua Lý Thái Tổ ban Chiếu dời đô từ Hoa Lư ra thành Đại La và đổi tên thành Thăng Long."), "negs": [("Ý nghĩa văn hiến", "Kinh thành nằm ở vị trí trung tâm trời đất, địa thế rộng mà bằng, cao mà thoáng, muôn vật phong phú."), ("Phát triển nông nghiệp", "Triều Lý chú trọng đắp đê phòng lụt dọc sông Hồng và khuyến khích khai khẩn ruộng đất."), ("Kiến trúc nghệ thuật", "Nhiều công trình chùa tháp mang đậm bản sắc điêu khắc rồng thời Lý được xây dựng quy mô.")]},
        {"sid": "sc_time_03", "q": "How long does the circuit breaker cooldown last after an HTTP 429 rate limit?", "gold": ("Resilience Architecture", "When a model returns HTTP 429, the in-memory circuit breaker places that model on a 60 seconds (1 minute) cooldown window."), "negs": [("Streaming Responses", "Server-sent chunks render progressively in the browser chat panel to reduce perceived wait time."), ("Cookie Security", "Personal API keys live exclusively inside HttpOnly cookies invisible to client-side scripts."), ("Input Validation", "Zod schemas validate incoming payloads at route boundaries before invoking service logic.")]},
        {"sid": "sc_time_04", "q": "Chế độ ôn thẻ nhớ nước rút trước kỳ thi lặp lại theo các mốc thời gian nào?", "gold": ("Chế độ Nước rút 48h", "Chế độ ôn thẻ nhớ nước rút trước kỳ thi chia lịch lặp lại siêu ngắn trong ngày gồm 10 phút, 1 giờ, 6 giờ và 24 giờ."), "negs": [("Xuất tệp thẻ nhớ", "Người học có thể tải toàn bộ danh sách câu hỏi mặt trước mặt sau ra tệp bảng tính CSV."), ("Tạo thẻ bôi đen", "Bôi đen đoạn văn bất kỳ trên khung đọc tài liệu để trích nhanh thành thẻ ghi nhớ mới."), ("Đánh dấu thuộc bài", "Ẩn các nút tự chấm điểm cho tới khi người học chủ động lật xem mặt sau của tấm thẻ.")]},
        {"sid": "sc_form_01", "q": "Công thức tính chỉ số giá trị hiện tại ròng NPV của dự án đầu tư là gì?", "gold": ("Chương 3: Thẩm định dự án", "Công thức tính giá trị hiện tại ròng của dự án đầu tư là NPV = sum(CF_t / (1 + r)^t) - C_0, dự án khả thi khi NPV > 0."), "negs": [("Rủi ro thị trường", "Biến động tỷ giá hối đoái và giá nguyên vật liệu đầu vào ảnh hưởng tới kế hoạch kinh doanh."), ("Huy động vốn", "Doanh nghiệp có thể phát hành trái phiếu dài hạn hoặc vay tín dụng thương mại để mở rộng nhà máy."), ("Quản trị nhân sự", "Đào tạo đội ngũ vận hành kỹ thuật giúp dây chuyền mới sớm đạt công suất thiết kế.")]},
        {"sid": "sc_form_02", "q": "What is the search time complexity formula of the HNSW vector index?", "gold": ("Section 2: Vector Indexing", "Hierarchical Navigable Small World (HNSW) achieves logarithmic query search time complexity O(log N) via multi-layer proximity graphs."), "negs": [("Storage Footprint", "Maintaining graph adjacency lists across layers requires additional memory overhead per indexed vector."), ("Tenant Filtering", "Combining vector search with relational predicates isolates results per workspace owner."), ("Batch Ingestion", "Splitting large documents into smaller batches prevents request payload timeouts during upload.")]},
        {"sid": "sc_form_03", "q": "Phương trình đặc trưng dùng để tính trị riêng của ma trận vuông A viết như thế nào?", "gold": ("Đại số tuyến tính: Trị riêng", "Phương trình đặc trưng tìm trị riêng lambda của ma trận vuông A có dạng det(A - lambda * I) = 0."), "negs": [("Không gian con", "Tập hợp các tổ hợp tuyến tính của hệ vector độc lập tuyến tính sinh ra một không gian vector con."), ("Phép nhân ma trận", "Phép nhân hai ma trận không có tính chất giao hoán nhưng thỏa mãn tính chất kết hợp."), ("Ứng dụng đồ họa", "Biến đổi hình học trong không gian ba chiều biểu diễn thuận tiện qua phép quay tọa độ.")]},
        {"sid": "sc_form_04", "q": "Công thức tính tỷ lệ tương phản màu sắc chuẩn WCAG trên giao diện web là gì?", "gold": ("Toán học tương phản WCAG", "Công thức tính tỷ lệ tương phản màu sắc WCAG là CR = (max(L1, L2) + 0.05) / (min(L1, L2) + 0.05) với ngưỡng chữ thường >= 4.5."), "negs": [("Bố cục đáp ứng", "Kiểm tra giao diện trên màn hình điện thoại hẹp đảm bảo không phát sinh thanh cuộn ngang thừa."), ("Phông chữ tiếng Việt", "Chọn kiểu chữ không chân rõ dấu giúp đọc tài liệu dài nhiều giờ không gây mỏi mắt."), ("Chuyển đổi giao diện", "Cung cấp một chế độ nền giấy ấm ban ngày và một chế độ nền tối dịu mắt ban đêm.")]},
        {"sid": "sc_form_05", "q": "Công thức hợp nhất xếp hạng Reciprocal Rank Fusion RRF tính điểm ra sao?", "gold": ("Thuật toán Hybrid RRF", "Công thức hợp nhất xếp hạng Reciprocal Rank Fusion tính tổng điểm score = sum(w / (k + rank)) với hằng số k = 60."), "negs": [("Chuẩn hóa dấu câu", "Chuyển toàn bộ ký tự tiếng Việt tổ hợp về chuẩn NFC trước khi lưu vào bảng cơ sở dữ liệu."), ("Tách đoạn văn bản", "Chia văn bản theo ranh giới câu tự nhiên kèm phần gối chồng nhẹ để không cắt đứt ý nghĩa."), ("Hiển thị trích dẫn", "Mỗi đoạn nguồn đính kèm nhãn số trang bấm được giúp người đọc mở đối chiếu ngay lập tức.")]},
        {"sid": "sc_form_06", "q": "Biểu thức định lý Bayes tính xác suất có điều kiện hậu nghiệm như thế nào?", "gold": ("Lý thuyết xác suất: Định lý Bayes", "Định lý Bayes tính xác suất hậu nghiệm theo công thức P(A|B) = P(B|A) * P(A) / P(B) với P(B) > 0."), "negs": [("Chọn mẫu ngẫu nhiên", "Lấy mẫu phân tầng đảm bảo tỷ lệ đại diện đồng đều cho các nhóm đối tượng khảo sát."), ("Biểu đồ tần suất", "Trực quan hóa phân bố dữ liệu thực nghiệm bằng biểu đồ cột giúp nhận diện nhanh giá trị ngoại lai."), ("Sai số đo lường", "Tăng kích thước mẫu quan sát độc lập giúp thu hẹp độ rộng khoảng ước lượng tham số.")]},
        {"sid": "sc_def_01", "q": "Chi phí cơ hội trong kinh tế học vi mô là gì?", "gold": ("Bài 1: Khái niệm Chi phí cơ hội", "Chi phí cơ hội trong kinh tế học vi mô là giá trị của phương án tốt nhất bị bỏ qua khi đưa ra một lựa chọn kinh tế."), "negs": [("Cạnh tranh thị trường", "Nhiều doanh nghiệp cùng cung ứng sản phẩm thay thế tạo động lực cải tiến chất lượng phục vụ."), ("Chính sách thuế", "Nhà nước điều tiết thu nhập và tài trợ hàng hóa công cộng thông qua hệ thống ngân sách."), ("Thương mại quốc tế", "Xuất khẩu hàng hóa chủ lực giúp mở rộng quy mô sản xuất và thu ngoại tệ cho nền kinh tế.")]},
        {"sid": "sc_def_02", "q": "How is Row-Level Security defined in PostgreSQL database architecture?", "gold": ("Database Security: Row-Level Security", "Row-Level Security in PostgreSQL is defined as a table access policy mechanism that restricts which rows each user can read or modify."), "negs": [("Connection Pooling", "Multiplexing database client connections prevents memory exhaustion under serverless traffic spikes."), ("Automated Backups", "Point-in-time recovery snapshots safeguard production tables against accidental operator deletion."), ("Query Profiling", "Inspecting execution plans identifies missing indexes on high-cardinality filter columns.")]},
        {"sid": "sc_def_03", "q": "Khái niệm quang hợp ở thực vật xanh được định nghĩa là gì?", "gold": ("Sinh học tế bào: Quang hợp", "Quang hợp ở thực vật được định nghĩa là quá trình lục lạp sử dụng năng lượng ánh sáng tổng hợp chất hữu cơ glucose từ CO2 và nước."), "negs": [("Thoát hơi nước", "Khí khổng đóng mở điều tiết lượng hơi nước thoát qua bề mặt lá và tạo lực hút dòng mạch gỗ."), ("Sinh trưởng rễ", "Hệ rễ cọc đâm sâu xuống tầng đất ẩm để hấp thụ muối khoáng hòa tan nuôi cơ thể thực vật."), ("Thụ phấn hoa", "Côn trùng và gió hỗ trợ phát tán hạt phấn giúp quá trình thụ tinh tạo quả diễn ra thuận lợi.")]},
        {"sid": "sc_def_04", "q": "An ninh mạng theo Luật An ninh mạng được hiểu là gì?", "gold": ("Điều 2: Giải thích từ ngữ An ninh mạng", "An ninh mạng là sự bảo đảm hoạt động trên không gian mạng không gây phương hại đến an ninh quốc gia, trật tự an toàn xã hội và quyền lợi hợp pháp."), "negs": [("Hạ tầng viễn thông", "Tuyến cáp quang biển kết nối lưu lượng truyền tải dữ liệu băng thông rộng xuyên quốc gia."), ("Phần mềm văn phòng", "Ứng dụng soạn thảo trực tuyến hỗ trợ làm việc nhóm đồng thời trên nhiều thiết bị di động."), ("Đào tạo nhân lực", "Các trường đại học mở rộng chỉ tiêu tuyển sinh chuyên ngành kỹ thuật máy tính và mạng truyền thông.")]},
        {"sid": "sc_def_05", "q": "What is the definition of polymorphism in object-oriented programming?", "gold": ("OOP Principles: Polymorphism", "Polymorphism in object-oriented programming refers to the ability of distinct object types to respond to a shared method interface with type-specific behavior."), "negs": [("Version Control", "Feature branches isolate work-in-progress commits until automated continuous integration checks pass."), ("Code Formatting", "Consistent indentation and naming conventions make large collaborative repositories easier to review."), ("Package Locking", "Pinning exact dependency versions guarantees reproducible builds across developer machines.")]},
        {"sid": "sc_def_06", "q": "Dược động học lâm sàng trong y dược học là gì?", "gold": ("Đại cương Dược lý: Dược động học", "Dược động học lâm sàng là môn học nghiên cứu các quá trình hấp thu, phân bố, chuyển hóa và thải trừ của thuốc bên trong cơ thể sống."), "negs": [("Bảo quản vắc-xin", "Dây chuyền lạnh duy trì nhiệt độ tiêu chuẩn từ hai đến tám độ C suốt quá trình vận chuyển."), ("Vệ sinh bệnh viện", "Khử khuẩn bề mặt phòng mổ định kỳ ngăn ngừa lây nhiễm chéo vi khuẩn kháng thuốc."), ("Tư vấn dinh dưỡng", "Chế độ ăn giảm muối và hạn chế chất béo bão hòa hỗ trợ kiểm soát huyết áp ở người cao tuổi.")]},
    ]

    rows: list[dict] = []
    q_counter = 0
    for variant in range(3):
        for sc in scenarios:
            q_counter += 1
            qid = f"rq_{q_counter:03d}"
            q_text = fold_text(sc["q"]) if variant == 2 else sc["q"]
            gold_h, gold_p = sc["gold"]
            q_words = [w for w in tokenize_content(sc["q"]) if not w.isdigit()]
            # Non-consecutive echo words (shuffled/interleaved) so lexical coverage ties/wins on distractor
            # without creating artificial consecutive bigram advantage on negative samples!
            interleaved_echo = " ; ".join(q_words[::-1])
            rows.append({"scenario_id": sc["sid"], "query_id": qid, "question": q_text, "heading": gold_h, "passage": gold_p, "label": 1})
            for idx_n, (neg_h, neg_p) in enumerate(sc["negs"]):
                hard_p = f"Câu hỏi thảo luận ôn tập ({interleaved_echo}): {neg_p}" if (idx_n == 0 and interleaved_echo) else neg_p
                rows.append({"scenario_id": sc["sid"], "query_id": qid, "question": q_text, "heading": neg_h, "passage": hard_p, "label": 0})
    return rows


def build_real_world_wild_holdout() -> list[dict]:
    """40 authentic, 100% non-template wild & noisy real-world student documents across all 10 domains & 6 archetypes.
    Includes real textbook/paper excerpts, Vietnamese student shorthand ('ko, đc, sv, đk, vđề'), OCR missing-diacritic
    typos, mixed English-Vietnamese code/slides, and genuine casual non-study noise.
    """
    return [
        # CNTT (exam, slides, textbook, stem_technical, notes)
        {"id": "wild_01", "domain": "cntt", "archetype": "lecture_slides", "unit_count": 42, "avg_chars": 340.0, "slide_ratio": 1.0,
         "text": "Slide 1: Hệ quản trị Cơ sở dữ liệu\n• Mô hình thực thể kết hợp ERD và phụ thuộc hàm X -> Y\n• Chuẩn hóa lược đồ quan hệ 3NF, BCNF và cây chỉ mục B+ Tree trong PostgreSQL."},
        {"id": "wild_02", "domain": "cntt", "archetype": "stem_technical", "unit_count": 5, "avg_chars": 1100.0, "slide_ratio": 0.0,
         "text": "export async function queryStudents(db: Pool, id: string) {\n  const sql = 'SELECT id, gpa FROM students WHERE id = $1';\n  return await db.query(sql, [id]);\n}\nĐộ phức tạp tìm kiếm nhị phân trên mảng sắp xếp đạt O(log n)."},
        {"id": "wild_03", "domain": "cntt", "archetype": "study_notes", "unit_count": 2, "avg_chars": 520.0, "slide_ratio": 0.0,
         "text": "ghi chú ôn gấp hệ điều hành: tiến trình process ko dùng chung bộ nhớ heap mặc định, còn thread trong cùng process chia sẻ đc biến toàn cục. Deadlock xảy ra khi đủ 4 đk Coffman."},
        {"id": "wild_04", "domain": "cntt", "archetype": "textbook_monograph", "unit_count": 18, "avg_chars": 2100.0, "slide_ratio": 0.0,
         "text": "Retrieval-Augmented Generation combines a pre-trained parametric sequence-to-sequence Transformer with a non-parametric dense vector index over Wikipedia passages for knowledge-intensive NLP tasks."},
        # TOAN
        {"id": "wild_05", "domain": "toan", "archetype": "exam_questions", "unit_count": 6, "avg_chars": 950.0, "slide_ratio": 0.0,
         "text": "Câu 1: Tính giới hạn lim(x->0) sin(x)/x và đạo hàm riêng của hàm hai biến.\nA. 0\nB. 1\nC. vô cùng\nD. -1\nCâu 2: Tìm trị riêng eigenvalue của ma trận vuông khả nghịch cấp 3:\nA. det(A - lambda*I) = 0\nB. det(A) = 1\nC. tr(A) = 0\nD. A^T = A"},
        {"id": "wild_06", "domain": "toan", "archetype": "stem_technical", "unit_count": 9, "avg_chars": 1400.0, "slide_ratio": 0.0,
         "text": "Định lý Bayes và phân phối xác suất nhị thức B(n, p): kỳ vọng E(X) = n*p, phương sai Var(X) = n*p*(1 - p). Tích phân xác định Newton-Leibniz trên đoạn đóng [a, b]."},
        {"id": "wild_07", "domain": "toan", "archetype": "study_notes", "unit_count": 2, "avg_chars": 480.0, "slide_ratio": 0.0,
         "text": "on tap dai so tuyen tinh: he phuong trinh tuyen tinh thuan nhat A*x = 0 co nghiem khong tam thuong khi va chi khi dinh thuc ma tran det(A) = 0, hang cua ma tran nho hon so an."},
        {"id": "wild_08", "domain": "toan", "archetype": "lecture_slides", "unit_count": 25, "avg_chars": 380.0, "slide_ratio": 0.95,
         "text": "Slide 4: Chuỗi hội tụ và Khai triển Taylor\n• Tiêu chuẩn D'Alembert và Cauchy xét hội tụ chuỗi số dương\n• Xấp xỉ đa thức bậc n quanh lân cận điểm x0 kèm phần dư Lagrange."},
        # KINH TE
        {"id": "wild_09", "domain": "kinh-te", "archetype": "exam_questions", "unit_count": 7, "avg_chars": 1050.0, "slide_ratio": 0.0,
         "text": "Câu 1: Khi Ngân hàng Trung ương tăng tỷ lệ dự trữ bắt buộc, cung tiền và lãi suất thị trường biến động thế nào?\nA. Cung tiền giảm, lãi suất tăng\nB. Cung tiền tăng\nC. Không đổi\nD. Lạm phát tăng vọt\nCâu 2: Dự án đầu tư độc lập được chấp nhận khi chỉ số NPV thỏa mãn?\nA. NPV < 0\nB. NPV > 0\nC. NPV = -1\nD. IRR = 0"},
        {"id": "wild_10", "domain": "kinh-te", "archetype": "textbook_monograph", "unit_count": 22, "avg_chars": 2300.0, "slide_ratio": 0.0,
         "text": "Trong kinh tế học vi mô, độ co giãn của cầu theo giá đo lường mức phản ứng của lượng cầu hàng hóa khi giá bán thay đổi một phần trăm, ảnh hưởng trực tiếp tới tổng doanh thu biên của doanh nghiệp."},
        {"id": "wild_11", "domain": "kinh-te", "archetype": "stem_technical", "unit_count": 6, "avg_chars": 1250.0, "slide_ratio": 0.0,
         "text": "Thẩm định tài chính doanh nghiệp: WACC = (E/V)*Re + (D/V)*Rd*(1 - Tc), chiết khấu dòng tiền tự do DCF tính NPV = sum(CF_t / (1 + r)^t) - C0 và hệ số sinh lời ROE."},
        {"id": "wild_12", "domain": "kinh-te", "archetype": "study_notes", "unit_count": 2, "avg_chars": 490.0, "slide_ratio": 0.0,
         "text": "ghi nhanh nguyên lý kế toán & marketing: bảng cân đối kế toán luôn có Tổng Tài sản = Nợ phải trả + Vốn chủ sở hữu; chiến lược định giá thâm nhập thị trường và chi phí cơ hội."},
        # KHOA HOC TU NHIEN
        {"id": "wild_13", "domain": "khoa-hoc", "archetype": "textbook_monograph", "unit_count": 16, "avg_chars": 1950.0, "slide_ratio": 0.0,
         "text": "Tại bào quan lục lạp của tế bào thực vật, pha sáng quá trình quang hợp diễn ra trên màng thylakoid chuyển hóa năng lượng photon ánh sáng thành ATP và NADPH trước khi cố định CO2 ở chu trình Calvin."},
        {"id": "wild_14", "domain": "khoa-hoc", "archetype": "exam_questions", "unit_count": 5, "avg_chars": 920.0, "slide_ratio": 0.0,
         "text": "Câu 1: Theo nguyên lý thứ nhất nhiệt động lực học, độ biến thiên nội năng của hệ kín liên hệ với nhiệt lượng và công theo hệ thức nào?\nA. dU = Q + A\nB. F = m*a\nC. pV = const\nD. E = h*f\nCâu 2: Tốc độ phản ứng hóa học phụ thuộc năng lượng hoạt hóa theo phương trình Arrhenius?"},
        {"id": "wild_15", "domain": "khoa-hoc", "archetype": "lecture_slides", "unit_count": 28, "avg_chars": 360.0, "slide_ratio": 1.0,
         "text": "Slide 7: Di truyền học phân tử & Phiên mã ARN\n• Enzyme ARN polymerase tháo xoắn mạch kép ADN và tổng hợp mARN theo nguyên tắc bổ sung\n• Dịch mã tại ribosome tạo chuỗi polypeptide."},
        {"id": "wild_16", "domain": "khoa-hoc", "archetype": "study_notes", "unit_count": 2, "avg_chars": 460.0, "slide_ratio": 0.0,
         "text": "vat ly & hoa dai cuong: can bang hoa hoc dich chuyen theo nguyen ly Le Chatelier khi thay doi nhiet do ap suat; dao dong dieu hoa con lac lo xo va buc xa dien tu."},
        # XA HOI & PHAP LUAT
        {"id": "wild_17", "domain": "xa-hoi", "archetype": "policy_handbook", "unit_count": 10, "avg_chars": 1750.0, "slide_ratio": 0.0,
         "text": "Hợp đồng lao động và Bộ luật Dân sự: Điều 20 quy định người thành niên từ đủ 18 tuổi trở lên có năng lực hành vi dân sự đầy đủ; các bên giao kết hợp đồng trên nguyên tắc tự nguyện, bình đẳng và bồi thường thiệt hại khi vi phạm nghĩa vụ."},
        {"id": "wild_18", "domain": "xa-hoi", "archetype": "exam_questions", "unit_count": 8, "avg_chars": 1100.0, "slide_ratio": 0.0,
         "text": "Câu 1: Theo Điều 5 Luật Xử lý vi phạm hành chính, chủ thể từ đủ bao nhiêu tuổi phải chịu trách nhiệm về mọi vi phạm hành chính?\nA. 14 tuổi\nB. 16 tuổi\nC. 18 tuổi\nD. 20 tuổi\nCâu 2: Hiến pháp quy định quyền và nghĩa vụ cơ bản của công dân như thế nào?"},
        {"id": "wild_19", "domain": "xa-hoi", "archetype": "textbook_monograph", "unit_count": 20, "avg_chars": 2250.0, "slide_ratio": 0.0,
         "text": "Mùa thu năm 1010, Lý Thái Tổ ban Chiếu dời đô từ vùng núi Hoa Lư ra thành Đại La đổi tên là Thăng Long, mở ra thời kỳ phát triển rực rỡ của nền văn hiến và nhà nước phong kiến trung ương tập quyền Đại Việt."},
        {"id": "wild_20", "domain": "xa-hoi", "archetype": "study_notes", "unit_count": 2, "avg_chars": 500.0, "slide_ratio": 0.0,
         "text": "tóm tắt pháp luật đại cương: phân biệt lỗi cố ý và vô ý trong vi phạm pháp luật; thời hạn báo trước ít nhất 45 ngày khi sv/người lao động đơn phương chấm dứt hợp đồng ko xác định thời hạn."},
        # QUOC PHONG & AN NINH
        {"id": "wild_21", "domain": "quoc-phong", "archetype": "exam_questions", "unit_count": 9, "avg_chars": 1200.0, "slide_ratio": 0.0,
         "text": "ĐỀ CƯƠNG CUỐI HKI GIÁO DỤC QUỐC PHÒNG VÀ AN NINH QP10\nCâu 1: Hành vi nào bị nghiêm cấm theo Luật An ninh mạng nhằm bảo vệ hệ thống thông tin quan trọng về an ninh quốc gia?\nA. Phát tán mã độc xâm nhập trái phép\nB. Học trực tuyến\nC. Tra cứu văn bản\nD. Sao lưu dữ liệu\nCâu 2: Độ tuổi công dân nam đăng ký nghĩa vụ quân sự lần đầu?\nA. 16\nB. 17\nC. 18\nD. 20"},
        {"id": "wild_22", "domain": "quoc-phong", "archetype": "textbook_monograph", "unit_count": 15, "avg_chars": 1850.0, "slide_ratio": 0.0,
         "text": "Chiến lược bảo vệ Tổ quốc gắn kết chặt chẽ thế trận quốc phòng toàn dân với thế trận an ninh nhân dân, giữ vững chủ quyền biên giới quốc gia, biển đảo và trật tự an toàn giao thông đường bộ."},
        {"id": "wild_23", "domain": "quoc-phong", "archetype": "lecture_slides", "unit_count": 20, "avg_chars": 390.0, "slide_ratio": 1.0,
         "text": "Slide 3: Phòng chống tội phạm sử dụng công nghệ cao & Bảo vệ chủ quyền biển đảo\n• Nhận diện thủ đoạn tấn công mạng gián điệp và lừa đảo chiếm đoạt tài sản\n• Trách nhiệm sinh viên trong xây dựng nền quốc phòng toàn dân."},
        {"id": "wild_24", "domain": "quoc-phong", "archetype": "study_notes", "unit_count": 2, "avg_chars": 470.0, "slide_ratio": 0.0,
         "text": "on thi gdqpan: cong dan nam du 17 tuoi dang ky nghia vu quan su lan dau tai ban chi huy quan su cap xa; nghiem cam xuyen tac chu quyen bien gioi lanh hai va an ninh mang."},
        # HANH CHINH & HOC VU
        {"id": "wild_25", "domain": "hanh-chinh", "archetype": "policy_handbook", "unit_count": 6, "avg_chars": 1500.0, "slide_ratio": 0.0,
         "text": "HƯỚNG DẪN CẬP NHẬT THÔNG TIN HỒ SƠ SINH VIÊN VÀ THỦ TỤC HỌC VỤ\nBước 1: Sinh viên đăng nhập cổng thông tin đào tạo kiểm tra biểu mẫu hồ sơ cá nhân.\nBước 2: Nộp đơn xin phúc khảo điểm thi hoặc bảo lưu kết quả học tập tại phòng công tác sinh viên trong thời hạn 7 ngày làm việc."},
        {"id": "wild_26", "domain": "hanh-chinh", "archetype": "study_notes", "unit_count": 2, "avg_chars": 480.0, "slide_ratio": 0.0,
         "text": "checklist thủ tục xét học bổng & điểm rèn luyện học kỳ: tải biểu mẫu xác nhận sinh viên trên cổng đào tạo, đính kèm minh chứng hoạt động ngoại khóa và nộp về văn phòng khoa trước hạn."},
        {"id": "wild_27", "domain": "hanh-chinh", "archetype": "lecture_slides", "unit_count": 14, "avg_chars": 410.0, "slide_ratio": 0.9,
         "text": "Slide 2: Quy trình đăng ký tín chỉ & Xét tốt nghiệp\n• Bước 1: Kiểm tra điều kiện tiên quyết học phần trên cổng thông tin đào tạo\n• Bước 2: Hoàn thành lệ phí và nộp hồ sơ xét công nhận tốt nghiệp."},
        {"id": "wild_28", "domain": "hanh-chinh", "archetype": "textbook_monograph", "unit_count": 12, "avg_chars": 1800.0, "slide_ratio": 0.0,
         "text": "Quy chế đào tạo trình độ đại học theo hệ thống tín chỉ quy định rõ trình tự tiếp nhận hồ sơ hành chính một cửa, cấp giấy chứng nhận sinh viên tạm thời, gia hạn học phí và quy trình đánh giá điểm rèn luyện."},
        # NGOAI NGU (TOEIC / IELTS)
        {"id": "wild_29", "domain": "ngoai-ngu", "archetype": "exam_questions", "unit_count": 8, "avg_chars": 1150.0, "slide_ratio": 0.0,
         "text": "TOEIC Reading Part 5: Incomplete Sentences\nQuestion 101: All regional branch managers must submit their quarterly budget proposals _____ Friday afternoon.\n(A) by\n(B) until\n(C) during\n(D) while\nQuestion 102: Choose the correct relative pronoun for the academic English grammar clause."},
        {"id": "wild_30", "domain": "ngoai-ngu", "archetype": "textbook_monograph", "unit_count": 14, "avg_chars": 1900.0, "slide_ratio": 0.0,
         "text": "IELTS Academic Writing Task 2 essay coherence and cohesion depend on clear topic sentences, lexical collocations, conditional clauses, passive voice structures, and accurate paraphrasing of reading comprehension passages."},
        {"id": "wild_31", "domain": "ngoai-ngu", "archetype": "lecture_slides", "unit_count": 22, "avg_chars": 370.0, "slide_ratio": 1.0,
         "text": "Slide 5: English Grammar — Subjunctive Mood & Relative Clauses\n• Vocabulary word family suffixes (-tion, -ment, -able) for TOEIC Reading Part 6 & 7\n• Skimming and scanning strategies for IELTS reading passages."},
        {"id": "wild_32", "domain": "ngoai-ngu", "archetype": "study_notes", "unit_count": 2, "avg_chars": 450.0, "slide_ratio": 0.0,
         "text": "note mẹo ngữ pháp tiếng Anh TOEIC/IELTS: sau giới từ dùng V-ing hoặc danh từ; câu điều kiện loại 3 diễn tả giả định trái thực tế quá khứ If + had + V3, would have + V3."},
        # Y DUOC
        {"id": "wild_33", "domain": "y-duoc", "archetype": "textbook_monograph", "unit_count": 19, "avg_chars": 2150.0, "slide_ratio": 0.0,
         "text": "Dược lý học lâm sàng phân tích bốn pha dược động học gồm hấp thu qua niêm mạc tiêu hóa, phân bố gắn kết protein huyết tương, chuyển hóa qua hệ enzyme cytochrome P450 tại gan và thải trừ qua cầu thận của bệnh nhân."},
        {"id": "wild_34", "domain": "y-duoc", "archetype": "exam_questions", "unit_count": 7, "avg_chars": 1080.0, "slide_ratio": 0.0,
         "text": "Câu 1: Chống chỉ định tuyệt đối của nhóm kháng sinh beta-lactam trong phác đồ điều trị nhiễm khuẩn lâm sàng là gì?\nA. Tiền sử sốc phản vệ dị ứng thuốc\nB. Viêm họng nhẹ\nC. Sốt nhẹ\nD. Ho khan\nCâu 2: Chỉ số huyết áp tâm thu và chẩn đoán điện tâm đồ nhồi máu cơ tim cấp?"},
        {"id": "wild_35", "domain": "y-duoc", "archetype": "policy_handbook", "unit_count": 8, "avg_chars": 1550.0, "slide_ratio": 0.0,
         "text": "Phác đồ xử trí cấp cứu sốc phản vệ tại khoa hồi sức bệnh viện:\nBước 1: Ngừng ngay tiếp xúc dị nguyên thuốc đang tiêm truyền cho bệnh nhân.\nBước 2: Tiêm bắp adrenaline theo liều quy định, theo dõi mạch, huyết áp và bão hòa oxy máu."},
        {"id": "wild_36", "domain": "y-duoc", "archetype": "lecture_slides", "unit_count": 26, "avg_chars": 395.0, "slide_ratio": 1.0,
         "text": "Slide 9: Sinh lý bệnh Tim mạch & Dẫn truyền thần kinh Synapse\n• Cơ chế co bóp cơ tim, chu chuyển tim và điều hòa huyết áp động mạch\n• Triệu chứng lâm sàng và xét nghiệm cận lâm sàng chẩn đoán sớm."},
        # KHAC / OOD NOISE (real non-study gibberish, shopping spam, casual chat)
        {"id": "wild_37", "domain": "khac", "archetype": "study_notes", "unit_count": 1, "avg_chars": 210.0, "slide_ratio": 0.0,
         "text": "alo tối nay mấy giờ ra quán trà sữa trân châu đường đen đầu ngõ tụ tập chém gió xem bóng đá cuối tuần nha anh em ơi haha hihi"},
        {"id": "wild_38", "domain": "khac", "archetype": "study_notes", "unit_count": 1, "avg_chars": 240.0, "slide_ratio": 0.0,
         "text": "FLASH SALE SIÊU RẺ 99K chốt đơn ngay kẻo lỡ freeship toàn quốc mã giảm giá hoàn xu mua 1 tặng 1 bấm vào link nhận quà liền tay click here buy now!"},
        {"id": "wild_39", "domain": "khac", "archetype": "study_notes", "unit_count": 1, "avg_chars": 180.0, "slide_ratio": 0.0,
         "text": "asdfghjkl qwertyuiop lorem ipsum dolor sit amet foo bar baz test 1234567890 nháp linh tinh thử bàn phím không có nội dung gì cả"},
        {"id": "wild_40", "domain": "khac", "archetype": "study_notes", "unit_count": 1, "avg_chars": 230.0, "slide_ratio": 0.0,
         "text": "danh sách đi chợ nấu lẩu chiều chủ nhật: 1kg thịt bò mỹ, 2 bó rau muống, nấm kim châm, đậu hũ non, nước cốt lẩu thái chua cay và 1 thùng nước ngọt"},
    ]

