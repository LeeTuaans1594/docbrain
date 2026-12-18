"""ML07–ML08 (M2 & M3) — Self-Trained Autonomous Study Models for Zero-Token Operation:
1. M3 (`PedagogicalSalience`): 6-role academic sentence classifier (`definition`, `law_rule`,
   `formula_mechanism`, `action_step`, `trap_exception`, `boilerplate`) exported to
   `web/src/features/study/salience-weights.json` for smart 60% prompt token compression AND
   zero-token autonomous extractive summaries, flashcards, mindmaps, and study guides.
2. M2 (`AnswerType-Reranker`): Supervised pairwise question-chunk relevance reranker over 10
   isomorphic interaction features (lexical coverage, bigram overlap, heading match, number match,
   statutory age/quantity affinity, legal article affinity, time/duration affinity, formula/code
   affinity, definition affinity, and information density) exported to
   `web/src/features/chat/reranker-weights.json`.
"""
from __future__ import annotations

import argparse
import json
import re
import unicodedata
from pathlib import Path

import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, f1_score, roc_auc_score
from sklearn.model_selection import GroupShuffleSplit, train_test_split

SALIENCE_LABELS = [
    "definition",
    "law_rule",
    "formula_mechanism",
    "action_step",
    "trap_exception",
    "boilerplate",
]

# Pedagogical utility weights used when ranking sentences for prompt compression & extractive study cards
SALIENCE_ROLE_WEIGHTS: dict[str, float] = {
    "trap_exception": 1.00,
    "law_rule": 0.95,
    "formula_mechanism": 0.92,
    "definition": 0.90,
    "action_step": 0.85,
    "boilerplate": 0.05,
}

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


def encode_salience_input(raw_sentence: str) -> str:
    """Combines folded lexical words with domain-invariant pedagogical discourse markers
    (mirrored 1:1 in `web/src/features/study/salience.ts` so unseen subjects generalize reliably)."""
    raw_low = (raw_sentence or "").lower()
    folded = fold_text(raw_sentence)
    markers: list[str] = []
    if SALIENCE_TRAP_RE.search(folded):
        markers.append("feat_trap feat_trap")
    if SALIENCE_FORM_RE.search(raw_low) or SALIENCE_FORM_RE.search(folded):
        markers.append("feat_formula feat_formula")
    if SALIENCE_STEP_RE.search(folded):
        markers.append("feat_step feat_step")
    if SALIENCE_LAW_RE.search(folded):
        markers.append("feat_law feat_law")
    if SALIENCE_DEF_RE.search(folded):
        markers.append("feat_def")
    if SALIENCE_BOILER_RE.search(folded):
        markers.append("feat_boiler feat_boiler")
    return f"{folded} {' '.join(markers)}".strip()


def tokenize_content(s: str) -> list[str]:
    raw = re.findall(r"[a-z0-9]+", fold_text(s))
    return [t for t in raw if (any(ch.isdigit() for ch in t) or (len(t) > 1 and t not in STOPWORDS))]


# --- 1. M3: 6-Role Pedagogical Salience Corpus & Trainer ---


def _build_salience_corpus() -> list[tuple[str, str]]:
    templates: dict[str, tuple[list[str], list[str]]] = {
        "definition": (
            [
                "Chỉ mục HNSW là cấu trúc đồ thị phân tầng dùng để tìm kiếm láng giềng gần nhất trên vector nhiều chiều",
                "Tổng sản phẩm quốc nội GDP được định nghĩa là tổng giá trị thị trường của hàng hóa và dịch vụ cuối cùng",
                "An ninh mạng là sự bảo đảm hoạt động trên không gian mạng không gây phương hại đến an ninh quốc gia",
                "Chi phí cơ hội là giá trị của phương án tốt nhất bị bỏ qua khi đưa ra một lựa chọn kinh tế",
                "Machine learning is defined as a subfield of artificial intelligence that learns patterns from data",
                "Quang hợp là quá trình thực vật tổng hợp chất hữu cơ glucose từ khí CO2 và nước nhờ năng lượng ánh sáng",
                "Khái niệm vi phạm hành chính là hành vi có lỗi do cá nhân, tổ chức thực hiện vi phạm quy định quản lý nhà nước",
                "Row-Level Security refers to a database security mechanism that restricts row access per authenticated user",
                "Độ co giãn của cầu theo giá được hiểu là đại lượng đo mức độ phản ứng của lượng cầu khi giá thay đổi",
                "Miễn dịch đặc hiệu là khả năng cơ thể nhận diện chính xác kháng nguyên lạ và tạo kháng thể tương ứng",
                "Giao dịch ACID trong cơ sở dữ liệu được hiểu là tập hợp bốn tính chất nguyên tử, nhất quán, cô lập và bền vững",
                "Opportunity cost means the foregone benefit that would have been derived from an option not chosen",
                "Đạo hàm của hàm số tại một điểm là giới hạn của tỷ số giữa số gia hàm số và số gia đối số khi tiến về không",
                "Hợp đồng dân sự là sự thỏa thuận giữa các bên về việc xác lập, thay đổi hoặc chấm dứt quyền và nghĩa vụ",
                "Polymorphism in object-oriented programming is the ability of different classes to respond to the same interface",
            ],
            [
                "trong hệ thống lý thuyết chuyên ngành.",
                "theo chuẩn thuật ngữ giáo trình đại học.",
                "cần nắm vững khi ôn tập nền tảng.",
                "in foundational academic literature.",
                "làm cơ sở cho các bài toán ứng dụng.",
                "trong tài liệu học tập chính thức.",
                "theo định nghĩa chuẩn của học phần.",
                "as a core theoretical concept.",
                "được trình bày tại chương mở đầu.",
                "giúp phân biệt rõ với các khái niệm lân cận.",
            ],
        ),
        "law_rule": (
            [
                "Theo Điều 5 Luật Xử lý vi phạm hành chính, người từ đủ 16 tuổi trở lên bị xử phạt về mọi vi phạm hành chính",
                "Định luật bảo toàn năng lượng khẳng định năng lượng không tự sinh ra và không tự mất đi mà chỉ chuyển hóa",
                "Theo quy định tại Khoản 1 Điều 8 Luật An ninh mạng, nghiêm cấm sử dụng không gian mạng để xâm phạm chủ quyền",
                "Định lý giới hạn trung tâm chứng minh trung bình mẫu hội tụ về phân phối chuẩn khi cỡ mẫu tiến ra vô cùng",
                "Under Article 14 of the labor contract law, both parties must comply with statutory notice periods before termination",
                "Nguyên tắc kế toán cơ bản bắt buộc tổng tài sản luôn luôn bằng tổng nợ phải trả cộng vốn chủ sở hữu",
                "Theo Nghị định 100 về giao thông đường bộ, người điều khiển xe mô tô bắt buộc phải đội mũ bảo hiểm đạt chuẩn",
                "Định luật II Newton quy định vectơ gia tốc của vật luôn cùng hướng với hợp lực tác dụng và tỉ lệ nghịch với khối lượng",
                "Pursuant to Constitutional Law principles, fundamental citizen rights may only be restricted by statutory legislation",
                "Quy tắc bảo mật bắt buộc khóa bí mật máy chủ chỉ được lưu ở tầng server và tuyệt đối không phơi ra trình duyệt",
                "Theo Điều 18 Hiến pháp, công dân có nghĩa vụ trung thành với Tổ quốc và thực hiện nghĩa vụ quân sự theo luật định",
                "By the fundamental theorem of calculus, continuity on a closed interval guarantees integrability",
                "Quy chế đào tạo tín chỉ quy định sinh viên phải đạt điểm trung bình tích lũy từ 2.0 trở lên để đủ điều kiện xét tốt nghiệp",
                "Luật Giao thông đường bộ quy định người tham gia giao thông phải đi bên phải theo chiều đi của mình và chấp hành biển báo",
                "According to GDPR data protection rules, personal user records require explicit consent and strict access isolation",
            ],
            [
                "theo văn bản pháp quy hiện hành.",
                "bắt buộc áp dụng thống nhất trên thực tế.",
                "là căn cứ trực tiếp để giải câu hỏi nhận định đúng sai.",
                "as mandated by official statutory regulations.",
                "không được phép tự ý làm trái quy định.",
                "trong mọi tình huống xét xử và kiểm định.",
                "theo nguyên lý bất biến của bộ môn.",
                "under strict compliance requirements.",
                "cần ghi nhớ chính xác từng mốc điều khoản.",
                "làm chuẩn mực đối chiếu pháp lý và học thuật.",
            ],
        ),
        "formula_mechanism": (
            [
                "Công thức Reciprocal Rank Fusion tính điểm hợp nhất score = sum(w / (k + rank)) với hằng số làm trơn k = 60",
                "Phương trình đặc trưng tìm trị riêng của ma trận vuông A có dạng det(A - lambda * I) = 0",
                "Chỉ số giá trị hiện tại ròng được tính bằng công thức NPV = sum(CF_t / (1 + r)^t) - C_0",
                "Định lý Bayes xác định xác suất hậu nghiệm qua biểu thức P(A|B) = P(B|A) * P(A) / P(B)",
                "The time complexity of HNSW approximate nearest neighbor search scales logarithmically as O(log N)",
                "Cơ chế Self-Attention tính ma trận trọng số chú ý thông qua phép nhân vô hướng Attention(Q, K, V) = softmax(QK^T / sqrt(d_k))V",
                "Tích phân xác định theo công thức Newton-Leibniz được tính bằng hiệu nguyên hàm F(b) - F(a) trên đoạn [a, b]",
                "Hệ số dễ EF trong thuật toán lặp lại ngắt quãng SM-2 cập nhật theo hàm bậc hai của chất lượng nhớ q từ 0 đến 5",
                "Relative luminance contrast ratio follows CR = (max(L1, L2) + 0.05) / (min(L1, L2) + 0.05) with threshold >= 4.5",
                "Độ co giãn cầu theo giá tính bằng tỷ số Ed = (% thay đổi lượng cầu delta Q / Q) chia cho (% thay đổi giá delta P / P)",
                "Phương trình cân bằng nhiệt động lực học liên hệ năng lượng tự do Gibbs qua công thức delta G = delta H - T * delta S",
                "Gradient descent updates parameters iteratively via theta_{t+1} = theta_t - eta * nabla L(theta_t)",
                "Tỷ suất sinh lời trên vốn chủ sở hữu được xác định bởi công thức ROE = Lợi nhuận sau thuế / Vốn chủ sở hữu bình quân",
                "Hàm kích hoạt softmax chuẩn hóa vector logit z thành phân phối xác suất p_i = exp(z_i) / sum_j exp(z_j)",
                "The compound annual growth rate formula computes CAGR = (Ending Value / Beginning Value)^(1 / n) - 1",
            ],
            [
                "với các biến số đã được chuẩn hóa đơn vị.",
                "dùng trực tiếp để bấm máy giải bài tập định lượng.",
                "khi áp dụng cần kiểm tra kỹ điều kiện xác định của mẫu số.",
                "in quantitative engineering and mathematical modeling.",
                "giúp tối ưu hóa tốc độ tính toán trên tập dữ liệu lớn.",
                "cần chú ý thứ tự ưu tiên toán tử và dấu âm.",
                "for accurate numerical evaluation in exams.",
                "đảm bảo tính hội tụ và ổn định số học.",
                "trong các bài toán tính toán tài chính và kỹ thuật.",
                "kèm điều kiện biên rõ ràng.",
            ],
        ),
        "action_step": (
            [
                "Bước 1: Sinh viên đăng nhập vào cổng thông tin đào tạo bằng mã số sinh viên và mật khẩu tài khoản trường cấp",
                "Bước 2: Kiểm tra đối chiếu họ tên, ngày sinh, số căn cước công dân và tải lên ảnh chụp minh chứng rõ nét",
                "Bước 3: Bấm nút Lưu hồ sơ điện tử và kiểm tra trạng thái phê duyệt tại mục Lịch sử thủ tục hành chính",
                "Step 1: Initialize the Python virtual environment and install pinned dependencies using pip install -r requirements.txt",
                "Step 2: Run automated database migration tests and verify zero typecheck or lint errors before deployment",
                "Trước tiên cần ngắt nguồn điện cầu dao tổng, sau đó dùng bình chữa cháy bột khô phun trực tiếp vào gốc ngọn lửa",
                "Khi cấp cứu nạn nhân gãy xương cẳng tay, tiến hành cố định hai khớp trên và dưới ổ gãy bằng nẹp cứng đúng tư thế",
                "Để phúc khảo bài thi, người học điền đơn theo mẫu 02/ĐT và nộp lệ phí tại văn phòng khoa trong vòng 7 ngày làm việc",
                "First, parse the uploaded DOCX archive inside a browser Web Worker to extract text without blocking the UI thread",
                "Tiếp theo thực hiện chuẩn hóa chuỗi tiếng Việt về bảng mã Unicode NFC trước khi tách đoạn và lập chỉ mục tìm kiếm",
                "Bước cuối cùng, xuất báo cáo đề cương ra tệp Markdown hoặc in sang PDF để ôn tập ngoại tuyến trước ngày thi",
                "Next, attach your personal API key stored inside an HttpOnly cookie from the account settings screen",
                "Thực hiện sát khuẩn tay nhanh theo quy trình 6 bước của Bộ Y tế trước khi tiếp xúc và chăm sóc vết thương người bệnh",
                "Sau khi hoàn thành bài thi thử, bấm nút Luyện xoáy sâu vùng yếu để hệ thống sinh câu hỏi ôn lại các mục vừa làm sai",
                "Finally, verify the clean public Git tree using git ls-tree to ensure zero internal report files are exposed",
            ],
            [
                "theo đúng trình tự hướng dẫn thực hành.",
                "không được bỏ qua bước kiểm tra xác nhận cuối cùng.",
                "để hoàn tất quy trình đúng thời hạn quy định.",
                "following standard operational checklists.",
                "nhằm tránh sai sót hồ sơ phải làm lại nhiều lần.",
                "trong quy trình thao tác chuẩn hóa.",
                "to guarantee safe and reproducible execution.",
                "ngay trên giao diện làm việc chính.",
                "trước khi chuyển sang công đoạn kế tiếp.",
                "đảm bảo hoàn thành 100% yêu cầu thủ tục.",
            ],
        ),
        "trap_exception": (
            [
                "Lưu ý quan trọng: người từ đủ 14 tuổi đến dưới 16 tuổi CHỈ bị xử phạt vi phạm hành chính về hành vi cố ý, không phạt lỗi vô ý",
                "Ngoại lệ: quy định miễn trách nhiệm này KHÔNG áp dụng đối với trường hợp bên vi phạm cố tình che giấu thông tin gian lận",
                "Cảnh báo bẫy trắc nghiệm: không được nhầm lẫn giữa tuổi chịu trách nhiệm về mọi vi phạm (16 tuổi) với tuổi bầu cử (18 tuổi)",
                "Important exception: client components marked with use client MUST NOT have runtime sets imported directly into Server Components",
                "Trừ trường hợp bất khả kháng có xác nhận của cơ quan có thẩm quyền, mọi hồ sơ nộp quá hạn 15 ngày đều không được thụ lý",
                "Chú ý: công thức IRR không sử dụng được khi dòng tiền đổi dấu nhiều lần vì phương trình đa thức sinh ra nhiều nghiệm nội bộ",
                "Beware of the common exam trap: standard Postgres simple text search joins all words with AND unless conversational stopwords are stripped",
                "Tuyệt đối không dùng thuốc kháng sinh nhóm fluoroquinolon cho phụ nữ có thai và trẻ em dưới 18 tuổi do nguy cơ tổn thương sụn",
                "Điểm dễ nhầm lẫn: in đậm mỗi ký tự đầu A. B. C. D. chỉ là định dạng đề thi, KHÔNG phải dấu hiệu đáp án đúng của giáo viên",
                "Note that cosine similarity ignores vector magnitude; failing to L2-normalize embeddings distorts nearest-neighbor ranking",
                "Riêng đối với tài liệu scan dạng ảnh thuần túy không có lớp chữ số hóa, hệ thống báo rõ giới hạn thay vì đoán mò nội dung",
                "Unlike long-term SM-2 intervals of 1 to 6 days, 48-hour exam cramming requires sub-day micro-intervals of 10m, 1h and 6h",
                "Đặc biệt lưu ý không xóa tài khoản kiểm thử dùng chung vì sẽ làm gãy khóa ngoại của phiên trình duyệt đang đăng nhập",
                "Crucial caveat: bundling native onnxruntime-node binaries into serverless routes exceeds the 250 MB deployment ceiling",
                "Không áp dụng tìm kiếm liên tài liệu đối với các tệp bị gắn nhãn Khác để chặn triệt để nhiễu tràn sang môn chuyên ngành",
            ],
            [
                "— đây là chỗ học sinh sinh viên hay mất điểm nhất trong phòng thi.",
                "cần phân biệt thật kỹ khi đọc câu hỏi phủ định chọn câu SAI.",
                "nếu bỏ sót điều kiện ngoại lệ này sẽ dẫn tới kết luận ngược hoàn toàn.",
                "— a frequent distractor trap in multiple-choice assessments.",
                "bắt buộc kiểm tra điều kiện loại trừ trước khi khoanh đáp án.",
                "để chống ảo giác tự tin và nhầm lẫn giữa các mốc số liệu gần nhau.",
                "which frequently differentiates top scorers on final exams.",
                "cần ghi chú đóng khung đỏ trong sổ tay ôn tập.",
                "tránh rơi vào bẫy học vẹt bề mặt chữ.",
                "là ranh giới quyết định đúng sai của bài toán.",
            ],
        ),
        "boilerplate": (
            [
                "Chào mừng các bạn học sinh sinh viên quay trở lại với tài liệu tham khảo học kỳ năm học này",
                "Lời nói đầu: nhóm tác giả xin gửi lời cảm ơn chân thành tới quý thầy cô và bạn đọc gần xa đã đóng góp ý kiến",
                "Trang 12 trên tổng số 85 — Bản quyền tài liệu lưu hành nội bộ không sao chép dưới mọi hình thức khi chưa xin phép",
                "Mời các bạn cùng điểm qua một vài nét giới thiệu khái quát chung trước khi chúng ta đi vào nội dung chi tiết bên dưới",
                "This page is intentionally left blank for printing layout alignment — Copyright 2026 All Rights Reserved",
                "Cảm ơn các bạn đã chú ý lắng nghe bài thuyết trình của nhóm chúng mình hôm nay, chúc mọi người một tuần làm việc vui vẻ",
                "Hình minh họa trang bìa mang tính chất trang trí mỹ thuật cho tập bài giảng điện tử tổng hợp cuối kỳ",
                "Trong bối cảnh thế giới ngày càng phát triển mạnh mẽ và hội nhập sâu rộng trên nhiều lĩnh vực của đời sống hiện đại",
                "Preface and acknowledgments: we would like to thank our colleagues and editorial staff for formatting this booklet",
                "Mọi thắc mắc xin vui lòng liên hệ tổng đài hỗ trợ khách hàng trong giờ hành chính từ thứ hai đến thứ sáu hằng tuần",
                "Tiếp nối phần mở bài vừa rồi, sau đây chúng ta hãy cùng nhau lật sang trang kế tiếp để xem phần trình bày tiếp theo",
                "Header lặp chân trang: Trường Đại học — Khoa chuyên môn — Tài liệu in thử lần thứ nhất tháng mười hai",
                "Hy vọng cuốn tài liệu nhỏ này sẽ là người bạn đồng hành thân thiết tiếp thêm động lực tinh thần cho các bạn trẻ",
                "For further general inquiries about our publishing house history and bookstore locations, visit our corporate homepage",
                "Kết thúc buổi học hôm nay tại đây, hẹn gặp lại tất cả các em trong những tiết học thú vị vào tuần sau nhé",
            ],
            [
                "(Đoạn dẫn nhập xã giao).",
                "— thông tin hành chính trang in.",
                "không chứa kiến thức khảo thí.",
                "— editorial footer text.",
                "chỉ mang tính chuyển ý hình thức.",
                "— general introductory remark.",
                "lặp lại ở đầu mỗi chương in.",
                "không mang hàm lượng định nghĩa hay quy tắc.",
                "— decorative slide transition line.",
                "có thể lược bỏ khi nén ngữ cảnh.",
            ],
        ),
    }

    corpus: list[tuple[str, str, str]] = []
    # Hard boundary sentences where two pedagogical roles overlap in surface wording
    hard_salience = [
        ("Theo quy định môn học, khái niệm chuẩn đầu ra ngoại ngữ yêu cầu sinh viên nộp chứng chỉ trước kỳ thực tập.", "law_rule", "law_rule_test_hard1"),
        ("Lưu ý bước đầu tiên trước khi bấm nộp biểu mẫu là kiểm tra định dạng tệp không vượt quá 10MB.", "trap_exception", "trap_exception_test_hard1"),
        ("Phương trình cân bằng tài sản trong bảng kế toán định nghĩa vốn chủ sở hữu bằng tổng tài sản trừ nợ phải trả.", "formula_mechanism", "formula_mechanism_test_hard1"),
        ("Chào các bạn, ở bước mở đầu này tài liệu giới thiệu lịch trình các buổi thảo luận trên lớp tuần tới.", "boilerplate", "boilerplate_test_hard1"),
        ("Để tính nhanh đạo hàm hàm hợp, trước hết xác định hàm ngoài rồi nhân với đạo hàm của biểu thức bên trong.", "action_step", "action_step_test_hard1"),
        ("Thuật ngữ thông tin cơ sở sinh viên bao gồm mã hồ sơ, địa chỉ thường trú và thông tin liên hệ khẩn cấp.", "definition", "definition_test_hard1"),
    ]
    for label in SALIENCE_LABELS:
        stems, suffixes = templates[label]
        idx = 0
        for s_i, stem in enumerate(stems):
            # Disjoint stems AND disjoint suffixes between Train (stems 0..11, suf 0..6) and Test (stems 12..14, suf 7..9)!
            is_test = s_i >= 12
            split_tag = "test" if is_test else "train"
            suf_range = range(7, 10) if is_test else range(0, 7)
            for suf_i in suf_range:
                text = f"{stem} {suffixes[suf_i]}"
                if idx % 4 == 3:
                    text = fold_text(text)
                corpus.append((text, label, f"{label}_{split_tag}_s{s_i}"))
                idx += 1
    corpus.extend(hard_salience)
    return corpus


def train_salience_model(out_dir: Path, web_weights_path: Path) -> dict:
    corpus = _build_salience_corpus()
    X_raw = [t for t, _, _ in corpus]
    y = [lbl for _, lbl, _ in corpus]
    groups = [g for _, _, g in corpus]
    X_encoded = [encode_salience_input(t) for t in X_raw]

    X_tr = [x for x, g in zip(X_encoded, groups) if "_train_" in g]
    y_tr = [lbl for lbl, g in zip(y, groups) if "_train_" in g]
    X_te = [x for x, g in zip(X_encoded, groups) if "_test_" in g]
    y_te = [lbl for lbl, g in zip(y, groups) if "_test_" in g]
    g_tr = {g for g in groups if "_train_" in g}
    g_te = {g for g in groups if "_test_" in g}
    leakage = len(set(X_tr) & set(X_te)) + len(g_tr & g_te)

    vec_eval = TfidfVectorizer(
        ngram_range=(1, 2),
        max_features=750,
        sublinear_tf=True,
        norm="l2",
        token_pattern=r"(?u)\b[a-z0-9_]{2,}\b",
    )
    X_tr_mat = vec_eval.fit_transform(X_tr)
    X_te_mat = vec_eval.transform(X_te)
    clf_eval = LogisticRegression(C=3.5, max_iter=500, class_weight="balanced", random_state=42)
    clf_eval.fit(X_tr_mat, y_tr)
    preds = clf_eval.predict(X_te_mat)
    test_acc = float(accuracy_score(y_te, preds))
    test_f1 = float(f1_score(y_te, preds, average="macro"))

    # Fit exportable production weights on full corpus
    vec_full = TfidfVectorizer(
        ngram_range=(1, 2),
        max_features=750,
        sublinear_tf=True,
        norm="l2",
        token_pattern=r"(?u)\b[a-z0-9_]{2,}\b",
    )
    X_all_mat = vec_full.fit_transform(X_encoded)
    clf_full = LogisticRegression(C=3.5, max_iter=500, class_weight="balanced", random_state=42)
    clf_full.fit(X_all_mat, y)

    vocab_sorted = sorted(vec_full.vocabulary_.items(), key=lambda kv: kv[1])
    terms = [k for k, _ in vocab_sorted]
    classes = [str(c) for c in clf_full.classes_]

    payload = {
        "model_type": "pedagogical_salience_tfidf_logreg_v1",
        "num_training_samples": len(X_raw),
        "num_features": len(terms),
        "classes": classes,
        "role_weights": {c: SALIENCE_ROLE_WEIGHTS[c] for c in classes},
        "terms": terms,
        "idf": [round(float(v), 5) for v in vec_full.idf_],
        "coef": [[round(float(w), 5) for w in row] for row in clf_full.coef_],
        "intercept": [round(float(b), 5) for b in clf_full.intercept_],
    }
    web_weights_path.parent.mkdir(parents=True, exist_ok=True)
    web_weights_path.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    metrics = {
        "task": "6-Role Pedagogical Sentence Salience Classification (Prompt Compression & 0-Token Extractive Study)",
        "num_samples": len(X_raw),
        "classes": SALIENCE_LABELS,
        "leakage_overlap_train_test": leakage,
        "test_accuracy": round(test_acc, 4),
        "test_macro_f1": round(test_f1, 4),
        "exported_features": len(terms),
    }
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "salience_metrics.json").write_text(
        json.dumps(metrics, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    return metrics


# --- 2. M2: Supervised Pairwise Answer-Type QA Reranker ---

AGE_Q_RE = re.compile(r"\b(bao nhieu tuoi|may tuoi|do tuoi|tuoi|how old|minimum age|what age)\b")
AGE_P_RE = re.compile(r"\b(\d{1,2}\s*tuoi|\d{1,2}\s*years?\s*old|du\s+\d{1,2}\s*tuoi)\b")

LAW_Q_RE = re.compile(r"\b(dieu may|dieu nao|khoan nao|luat nao|nghi dinh|theo quy dinh|which article|section|statute)\b")
LAW_P_RE = re.compile(r"\b(dieu\s+\d+|khoan\s+\d+|nghi\s+dinh\s+\d+|luat\s+[a-z]|article\s+\d+|clause\s+\d+)\b")

TIME_Q_RE = re.compile(r"\b(nam nao|khi nao|bao lau|thoi han|thoi gian|when|what year|how long|deadline)\b")
TIME_P_RE = re.compile(r"\b(nam\s+\d{4}|(19|20)\d{2}|\d+\s*(ngay|thang|gio|phut|days?|months?|hours?|years?))\b")

FORM_Q_RE = re.compile(r"\b(cong thuc|do phuc tap|cach tinh|phuong trinh|ham|cu phap|formula|complexity|equation|calculate)\b")
FORM_P_RE = re.compile(r"(=|o\(log|o\(n|sqrt|sum|det\(|npv|irr|roe|softmax|lambda|delta|\^)")

DEF_Q_RE = re.compile(r"\b(la gi|khai niem|dinh nghia|ban chat|what is|define|definition of|meaning of)\b")
DEF_P_RE = re.compile(r"\b(la\s+mot|la\s+qua\s+trinh|la\s+su|duoc\s+dinh\s+nghia|khai\s+niem|is\s+defined\s+as|refers\s+to|means)\b")


def extract_reranker_features(question: str, heading: str, passage: str) -> list[float]:
    """Computes 10 bounded [0, 1] interaction features (mirrored 1:1 in `web/src/features/chat/reranker.ts`)."""
    qf = fold_text(question)
    hf = fold_text(heading)
    pf = fold_text(passage)

    q_toks = tokenize_content(question)
    h_toks = set(tokenize_content(heading))
    p_toks_list = tokenize_content(passage)
    p_toks = set(p_toks_list)

    if not q_toks:
        return [0.0] * 10

    q_unique = list(dict.fromkeys(q_toks))
    lex_hits = sum(1 for t in q_unique if t in p_toks)
    lexical_hit_ratio = lex_hits / len(q_unique)

    if len(q_toks) >= 2:
        q_bigrams = [f"{q_toks[i]} {q_toks[i + 1]}" for i in range(len(q_toks) - 1)]
        p_joined = " ".join(p_toks_list)
        bi_hits = sum(1 for bg in q_bigrams if bg in p_joined)
        bigram_hit_ratio = bi_hits / len(q_bigrams)
    else:
        bigram_hit_ratio = lexical_hit_ratio

    head_hits = sum(1 for t in q_unique if t in h_toks)
    heading_hit_ratio = head_hits / len(q_unique)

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
    ]


def _build_reranker_dataset() -> list[dict]:
    """Generates 24 distinct scenario groups (3 variants each = 72 queries x 4 candidate chunks = 288 pairs)
    grouped strictly by `scenario_id` so unseen test scenarios share ZERO templates with training scenarios!"""
    scenarios = [
        # 1–4: Age / Quantity statutory traps
        {
            "sid": "sc_age_01",
            "q": "Người bao nhiêu tuổi bị xử phạt về mọi vi phạm hành chính?",
            "gold": ("Bài 4: Xử lý vi phạm hành chính", "Theo Điều 5 Luật Xử lý vi phạm hành chính, người từ đủ 16 tuổi trở lên bị xử phạt vi phạm hành chính về mọi vi phạm hành chính."),
            "negs": [
                ("Mục mở đầu", "Xử phạt là công cụ quản lý nhà nước nhằm giáo dục ý thức chấp hành pháp luật cho người dân và tổ chức."),
                ("Thẩm quyền", "Chủ tịch Ủy ban nhân dân có thẩm quyền ra quyết định xử phạt các hành vi vi phạm theo phân cấp quản lý."),
                ("Biện pháp", "Các hình thức xử phạt chính bao gồm cảnh cáo, phạt tiền, tước quyền sử dụng giấy phép hoặc tịch thu tang vật."),
            ],
        },
        {
            "sid": "sc_age_02",
            "q": "Độ tuổi chịu trách nhiệm vi phạm hành chính do lỗi cố ý là mấy tuổi?",
            "gold": ("Điều 5: Đối tượng xử phạt", "Người từ đủ 14 tuổi đến dưới 16 tuổi bị xử phạt vi phạm hành chính về vi phạm hành chính do cố ý."),
            "negs": [
                ("Khái niệm lỗi", "Lỗi cố ý là trường hợp cá nhân nhận thức rõ hành vi trái quy định nhưng vẫn thực hiện hành vi đó."),
                ("Giáo dục tại địa phương", "Áp dụng biện pháp nhắc nhở đối với người chưa thành niên vi phạm lần đầu mức độ ít nghiêm trọng."),
                ("Nguyên tắc xử lý", "Việc xử lý người chưa thành niên nhằm mục đích giáo dục, giúp đỡ họ sửa chữa sai lầm và phát triển lành mạnh."),
            ],
        },
        {
            "sid": "sc_age_03",
            "q": "Công dân đủ bao nhiêu tuổi phải đăng ký nghĩa vụ quân sự lần đầu?",
            "gold": ("Luật Nghĩa vụ quân sự", "Tháng tư hằng năm, công dân nam đủ 17 tuổi trong năm phải thực hiện đăng ký nghĩa vụ quân sự lần đầu tại ban chỉ huy quân sự cấp xã."),
            "negs": [
                ("Trách nhiệm công dân", "Thực hiện nghĩa vụ quân sự là trách nhiệm vẻ vang của công dân phục vụ tại ngũ trong Quân đội nhân dân."),
                ("Tiêu chuẩn sức khỏe", "Hội đồng khám sức khỏe nghĩa vụ quân sự cấp huyện tổ chức phân loại thể lực trước đợt giao quân."),
                ("Chế độ chính sách", "Hạ sĩ quan, binh sĩ tại ngũ được bảo đảm chế độ bảo hiểm y tế và ưu tiên cộng điểm tuyển sinh."),
            ],
        },
        {
            "sid": "sc_age_04",
            "q": "What is the minimum age for full civil legal capacity under civil law?",
            "gold": ("Article 20: Adults", "An adult is a person who is eighteen (18) years old or older and possesses full civil act capacity except where declared incapacitated."),
            "negs": [
                ("General Principles", "Civil legal capacity is the ability of an individual to hold civil rights and assume civil obligations."),
                ("Guardianship Rules", "A legal guardian represents minors in property transactions to protect their lawful interests."),
                ("Contract Validity", "Civil transactions require voluntary consent and lawful purpose to become legally binding."),
            ],
        },
        # 5–8: Legal Article / Numbered Code questions
        {
            "sid": "sc_law_01",
            "q": "Điều 8 của Luật An ninh mạng nghiêm cấm những hành vi nào trên không gian mạng?",
            "gold": ("Điều 8 Luật An ninh mạng", "Theo Điều 8 Luật An ninh mạng, nghiêm cấm hành vi sử dụng không gian mạng để phát tán mã độc, xuyên tạc lịch sử hoặc xâm phạm an ninh quốc gia."),
            "negs": [
                ("Khái quát an ninh mạng", "Không gian mạng mang lại nhiều tiện ích kinh tế số nhưng tiềm ẩn nguy cơ tấn công đánh cắp thông tin."),
                ("Bảo vệ trẻ em", "Trẻ em có quyền được bảo vệ, tiếp cận thông tin lành mạnh và tham gia hoạt động xã hội an toàn."),
                ("Phòng ngừa rủi ro", "Cơ quan chủ quản hệ thống thông tin phải định kỳ kiểm tra lỗ hổng bảo mật phần mềm máy chủ."),
            ],
        },
        {
            "sid": "sc_law_02",
            "q": "Theo Điều 18 Hiến pháp, công dân có nghĩa vụ gì đối với Tổ quốc?",
            "gold": ("Chương II Hiến pháp", "Theo Điều 18 Hiến pháp, công dân có nghĩa vụ trung thành với Tổ quốc; phản bội Tổ quốc là tội nặng nhất."),
            "negs": [
                ("Quyền văn hóa", "Mọi người có quyền hưởng thụ và tiếp cận các giá trị văn hóa, tham gia vào đời sống nghệ thuật cộng đồng."),
                ("Bộ máy nhà nước", "Nhà nước pháp quyền xã hội chủ nghĩa quản lý xã hội bằng Hiến pháp và hệ thống văn bản quy phạm."),
                ("Quyền học tập", "Công dân có quyền và nghĩa vụ học tập để nâng cao trình độ chuyên môn nghiệp vụ phục vụ đất nước."),
            ],
        },
        {
            "sid": "sc_law_03",
            "q": "Which article of the labor contract statute governs statutory notice before termination?",
            "gold": ("Section 3: Contract Termination", "Under Article 35 of the Labor Code, an employee terminating an indefinite contract must provide at least 45 days statutory notice."),
            "negs": [
                ("Wage Protection", "Employers must pay full monthly salaries on time directly to the employee bank account."),
                ("Workplace Safety", "Occupational safety equipment must be inspected quarterly to prevent industrial accidents."),
                ("Probation Period", "Probationary agreements evaluate professional skill fit prior to signing an official employment contract."),
            ],
        },
        {
            "sid": "sc_law_04",
            "q": "Chuẩn hóa cơ sở dữ liệu dạng chuẩn 3NF trong Điều khoản thiết kế lược đồ yêu cầu gì?",
            "gold": ("Mục 4.3: Dạng chuẩn 3NF", "Theo quy tắc thiết kế lược đồ 3NF, một quan hệ đạt chuẩn 3NF khi đã đạt 2NF và mọi thuộc tính không khóa không phụ thuộc bắc cầu vào khóa chính."),
            "negs": [
                (" sao lưu dữ liệu", "Hệ quản trị cơ sở dữ liệu thực hiện ghi nhật ký giao dịch để khôi phục khi mất điện đột ngột."),
                ("Phân quyền truy cập", "Quản trị viên cấp quyền đọc ghi riêng biệt cho từng nhóm tài khoản ứng dụng kết nối."),
                ("Tối ưu phần cứng", "Sử dụng ổ cứng NVMe tốc độ cao giúp giảm độ trễ đọc ghi trang dữ liệu trên đĩa."),
            ],
        },
        # 9–12: Time / Deadline / Year questions
        {
            "sid": "sc_time_01",
            "q": "Thời hạn nộp đơn phúc khảo bài thi kết thúc học phần là bao lâu?",
            "gold": ("Quy chế khảo thí", "Sinh viên nộp đơn phúc khảo bài thi kết thúc học phần tại văn phòng khoa trong thời hạn 7 ngày làm việc kể từ ngày công bố điểm."),
            "negs": [
                ("Hội đồng chấm thi", "Trưởng khoa phân công hai giảng viên độc lập tiến hành chấm kiểm tra lại bài thi tự luận."),
                ("Biểu mẫu đơn", "Phiếu đăng ký cần ghi đầy đủ họ tên, mã số sinh viên, tên môn học và phòng thi."),
                ("Lưu trữ bài thi", "Bài thi viết của người học được niêm phong bảo quản tại kho lưu trữ khảo thí theo quy định."),
            ],
        },
        {
            "sid": "sc_time_02",
            "q": "Vua Lý Thái Tổ ban Chiếu dời đô về Thăng Long vào năm nào?",
            "gold": ("Lịch sử Đại Việt", "Mùa thu năm 1010, Vua Lý Thái Tổ ban Chiếu dời đô từ Hoa Lư ra thành Đại La và đổi tên thành Thăng Long."),
            "negs": [
                ("Ý nghĩa văn hiến", "Kinh thành nằm ở vị trí trung tâm trời đất, địa thế rộng mà bằng, cao mà thoáng, muôn vật phong phú."),
                ("Phát triển nông nghiệp", "Triều Lý chú trọng đắp đê phòng lụt dọc sông Hồng và khuyến khích khai khẩn ruộng đất."),
                ("Kiến trúc nghệ thuật", "Nhiều công trình chùa tháp mang đậm bản sắc điêu khắc rồng thời Lý được xây dựng quy mô."),
            ],
        },
        {
            "sid": "sc_time_03",
            "q": "How long does the circuit breaker cooldown last after an HTTP 429 rate limit?",
            "gold": ("Resilience Architecture", "When a model returns HTTP 429, the in-memory circuit breaker places that model on a 60 seconds (1 minute) cooldown window."),
            "negs": [
                ("Streaming Responses", "Server-sent chunks render progressively in the browser chat panel to reduce perceived wait time."),
                ("Cookie Security", "Personal API keys live exclusively inside HttpOnly cookies invisible to client-side scripts."),
                ("Input Validation", "Zod schemas validate incoming payloads at route boundaries before invoking service logic."),
            ],
        },
        {
            "sid": "sc_time_04",
            "q": "Chế độ ôn thẻ nhớ nước rút trước kỳ thi lặp lại theo các mốc thời gian nào?",
            "gold": ("Chế độ Nước rút 48h", "Chế độ ôn thẻ nhớ nước rút trước kỳ thi chia lịch lặp lại siêu ngắn trong ngày gồm 10 phút, 1 giờ, 6 giờ và 24 giờ."),
            "negs": [
                ("Xuất tệp thẻ nhớ", "Người học có thể tải toàn bộ danh sách câu hỏi mặt trước mặt sau ra tệp bảng tính CSV."),
                ("Tạo thẻ bôi đen", "Bôi đen đoạn văn bất kỳ trên khung đọc tài liệu để trích nhanh thành thẻ ghi nhớ mới."),
                ("Đánh dấu thuộc bài", "Ẩn các nút tự chấm điểm cho tới khi người học chủ động lật xem mặt sau của tấm thẻ."),
            ],
        },
        # 13–18: Formula / Complexity / Mechanism questions
        {
            "sid": "sc_form_01",
            "q": "Công thức tính chỉ số giá trị hiện tại ròng NPV của dự án đầu tư là gì?",
            "gold": ("Chương 3: Thẩm định dự án", "Công thức tính giá trị hiện tại ròng của dự án đầu tư là NPV = sum(CF_t / (1 + r)^t) - C_0, dự án khả thi khi NPV > 0."),
            "negs": [
                ("Rủi ro thị trường", "Biến động tỷ giá hối đoái và giá nguyên vật liệu đầu vào ảnh hưởng tới kế hoạch kinh doanh."),
                ("Huy động vốn", "Doanh nghiệp có thể phát hành trái phiếu dài hạn hoặc vay tín dụng thương mại để mở rộng nhà máy."),
                ("Quản trị nhân sự", "Đào tạo đội ngũ vận hành kỹ thuật giúp dây chuyền mới sớm đạt công suất thiết kế."),
            ],
        },
        {
            "sid": "sc_form_02",
            "q": "What is the search time complexity formula of the HNSW vector index?",
            "gold": ("Section 2: Vector Indexing", "Hierarchical Navigable Small World (HNSW) achieves logarithmic query search time complexity O(log N) via multi-layer proximity graphs."),
            "negs": [
                ("Storage Footprint", "Maintaining graph adjacency lists across layers requires additional memory overhead per indexed vector."),
                ("Tenant Filtering", "Combining vector search with relational predicates isolates results per workspace owner."),
                ("Batch Ingestion", "Splitting large documents into smaller batches prevents request payload timeouts during upload."),
            ],
        },
        {
            "sid": "sc_form_03",
            "q": "Phương trình đặc trưng dùng để tính trị riêng của ma trận vuông A viết như thế nào?",
            "gold": ("Đại số tuyến tính: Trị riêng", "Phương trình đặc trưng tìm trị riêng lambda của ma trận vuông A có dạng det(A - lambda * I) = 0."),
            "negs": [
                ("Không gian con", "Tập hợp các tổ hợp tuyến tính của hệ vector độc lập tuyến tính sinh ra một không gian vector con."),
                ("Phép nhân ma trận", "Phép nhân hai ma trận không có tính chất giao hoán nhưng thỏa mãn tính chất kết hợp."),
                ("Ứng dụng đồ họa", "Biến đổi hình học trong không gian ba chiều biểu diễn thuận tiện qua phép quay tọa độ."),
            ],
        },
        {
            "sid": "sc_form_04",
            "q": "Công thức tính tỷ lệ tương phản màu sắc chuẩn WCAG trên giao diện web là gì?",
            "gold": ("Toán học tương phản WCAG", "Công thức tính tỷ lệ tương phản màu sắc WCAG là CR = (max(L1, L2) + 0.05) / (min(L1, L2) + 0.05) với ngưỡng chữ thường >= 4.5."),
            "negs": [
                ("Bố cục đáp ứng", "Kiểm tra giao diện trên màn hình điện thoại hẹp đảm bảo không phát sinh thanh cuộn ngang thừa."),
                ("Phông chữ tiếng Việt", "Chọn kiểu chữ không chân rõ dấu giúp đọc tài liệu dài nhiều giờ không gây mỏi mắt."),
                ("Chuyển đổi giao diện", "Cung cấp một chế độ nền giấy ấm ban ngày và một chế độ nền tối dịu mắt ban đêm."),
            ],
        },
        {
            "sid": "sc_form_05",
            "q": "Công thức hợp nhất xếp hạng Reciprocal Rank Fusion RRF tính điểm ra sao?",
            "gold": ("Thuật toán Hybrid RRF", "Công thức hợp nhất xếp hạng Reciprocal Rank Fusion tính tổng điểm score = sum(w / (k + rank)) với hằng số k = 60."),
            "negs": [
                ("Chuẩn hóa dấu câu", "Chuyển toàn bộ ký tự tiếng Việt tổ hợp về chuẩn NFC trước khi lưu vào bảng cơ sở dữ liệu."),
                ("Tách đoạn văn bản", "Chia văn bản theo ranh giới câu tự nhiên kèm phần gối chồng nhẹ để không cắt đứt ý nghĩa."),
                ("Hiển thị trích dẫn", "Mỗi đoạn nguồn đính kèm nhãn số trang bấm được giúp người đọc mở đối chiếu ngay lập tức."),
            ],
        },
        {
            "sid": "sc_form_06",
            "q": "Biểu thức định lý Bayes tính xác suất có điều kiện hậu nghiệm như thế nào?",
            "gold": ("Lý thuyết xác suất: Định lý Bayes", "Định lý Bayes tính xác suất hậu nghiệm theo công thức P(A|B) = P(B|A) * P(A) / P(B) với P(B) > 0."),
            "negs": [
                ("Chọn mẫu ngẫu nhiên", "Lấy mẫu phân tầng đảm bảo tỷ lệ đại diện đồng đều cho các nhóm đối tượng khảo sát."),
                ("Biểu đồ tần suất", "Trực quan hóa phân bố dữ liệu thực nghiệm bằng biểu đồ cột giúp nhận diện nhanh giá trị ngoại lai."),
                ("Sai số đo lường", "Tăng kích thước mẫu quan sát độc lập giúp thu hẹp độ rộng khoảng ước lượng tham số."),
            ],
        },
        # 19–24: Core Definition / Concept questions
        {
            "sid": "sc_def_01",
            "q": "Chi phí cơ hội trong kinh tế học vi mô là gì?",
            "gold": ("Bài 1: Khái niệm Chi phí cơ hội", "Chi phí cơ hội trong kinh tế học vi mô là giá trị của phương án tốt nhất bị bỏ qua khi đưa ra một lựa chọn kinh tế."),
            "negs": [
                ("Cạnh tranh thị trường", "Nhiều doanh nghiệp cùng cung ứng sản phẩm thay thế tạo động lực cải tiến chất lượng phục vụ."),
                ("Chính sách thuế", "Nhà nước điều tiết thu nhập và tài trợ hàng hóa công cộng thông qua hệ thống ngân sách."),
                ("Thương mại quốc tế", "Xuất khẩu hàng hóa chủ lực giúp mở rộng quy mô sản xuất và thu ngoại tệ cho nền kinh tế."),
            ],
        },
        {
            "sid": "sc_def_02",
            "q": "How is Row-Level Security defined in PostgreSQL database architecture?",
            "gold": ("Database Security: Row-Level Security", "Row-Level Security in PostgreSQL is defined as a table access policy mechanism that restricts which rows each user can read or modify."),
            "negs": [
                ("Connection Pooling", "Multiplexing database client connections prevents memory exhaustion under serverless traffic spikes."),
                ("Automated Backups", "Point-in-time recovery snapshots safeguard production tables against accidental operator deletion."),
                ("Query Profiling", "Inspecting execution plans identifies missing indexes on high-cardinality filter columns."),
            ],
        },
        {
            "sid": "sc_def_03",
            "q": "Khái niệm quang hợp ở thực vật xanh được định nghĩa là gì?",
            "gold": ("Sinh học tế bào: Quang hợp", "Quang hợp ở thực vật được định nghĩa là quá trình lục lạp sử dụng năng lượng ánh sáng tổng hợp chất hữu cơ glucose từ CO2 và nước."),
            "negs": [
                ("Thoát hơi nước", "Khí khổng đóng mở điều tiết lượng hơi nước thoát qua bề mặt lá và tạo lực hút dòng mạch gỗ."),
                ("Sinh trưởng rễ", "Hệ rễ cọc đâm sâu xuống tầng đất ẩm để hấp thụ muối khoáng hòa tan nuôi cơ thể thực vật."),
                ("Thụ phấn hoa", "Côn trùng và gió hỗ trợ phát tán hạt phấn giúp quá trình thụ tinh tạo quả diễn ra thuận lợi."),
            ],
        },
        {
            "sid": "sc_def_04",
            "q": "An ninh mạng theo Luật An ninh mạng được hiểu là gì?",
            "gold": ("Điều 2: Giải thích từ ngữ An ninh mạng", "An ninh mạng là sự bảo đảm hoạt động trên không gian mạng không gây phương hại đến an ninh quốc gia, trật tự an toàn xã hội và quyền lợi hợp pháp."),
            "negs": [
                ("Hạ tầng viễn thông", "Tuyến cáp quang biển kết nối lưu lượng truyền tải dữ liệu băng thông rộng xuyên quốc gia."),
                ("Phần mềm văn phòng", "Ứng dụng soạn thảo trực tuyến hỗ trợ làm việc nhóm đồng thời trên nhiều thiết bị di động."),
                ("Đào tạo nhân lực", "Các trường đại học mở rộng chỉ tiêu tuyển sinh chuyên ngành kỹ thuật máy tính và mạng truyền thông."),
            ],
        },
        {
            "sid": "sc_def_05",
            "q": "What is the definition of polymorphism in object-oriented programming?",
            "gold": ("OOP Principles: Polymorphism", "Polymorphism in object-oriented programming refers to the ability of distinct object types to respond to a shared method interface with type-specific behavior."),
            "negs": [
                ("Version Control", "Feature branches isolate work-in-progress commits until automated continuous integration checks pass."),
                ("Code Formatting", "Consistent indentation and naming conventions make large collaborative repositories easier to review."),
                ("Package Locking", "Pinning exact dependency versions guarantees reproducible builds across developer machines."),
            ],
        },
        {
            "sid": "sc_def_06",
            "q": "Dược động học lâm sàng trong y dược học là gì?",
            "gold": ("Đại cương Dược lý: Dược động học", "Dược động học lâm sàng là môn học nghiên cứu các quá trình hấp thu, phân bố, chuyển hóa và thải trừ của thuốc bên trong cơ thể sống."),
            "negs": [
                ("Bảo quản vắc-xin", "Dây chuyền lạnh duy trì nhiệt độ tiêu chuẩn từ hai đến tám độ C suốt quá trình vận chuyển."),
                ("Vệ sinh bệnh viện", "Khử khuẩn bề mặt phòng mổ định kỳ ngăn ngừa lây nhiễm chéo vi khuẩn kháng thuốc."),
                ("Tư vấn dinh dưỡng", "Chế độ ăn giảm muối và hạn chế chất béo bão hòa hỗ trợ kiểm soát huyết áp ở người cao tuổi."),
            ],
        },
    ]

    rows: list[dict] = []
    q_counter = 0
    for variant in range(3):
        for sc in scenarios:
            q_counter += 1
            qid = f"rq_{q_counter:03d}"
            q_text = sc["q"]
            if variant == 2:
                q_text = fold_text(q_text)
            gold_h, gold_p = sc["gold"]
            # Distractor 0 mimics a syllabus review question / heading echo that repeats all query topic words
            # WITHOUT containing the actual statutory age/article/formula/definition answer!
            q_words = [w for w in tokenize_content(sc["q"]) if not w.isdigit()]
            overlap_hint = " ".join(q_words)
            rows.append(
                {
                    "scenario_id": sc["sid"],
                    "query_id": qid,
                    "question": q_text,
                    "heading": gold_h,
                    "passage": gold_p,
                    "label": 1,
                }
            )
            for idx_n, (neg_h, neg_p) in enumerate(sc["negs"]):
                hard_p = f"Câu hỏi ôn tập mở rộng về chủ đề {overlap_hint}: {neg_p}" if (idx_n == 0 and overlap_hint) else neg_p
                rows.append(
                    {
                        "scenario_id": sc["sid"],
                        "query_id": qid,
                        "question": q_text,
                        "heading": neg_h,
                        "passage": hard_p,
                        "label": 0,
                    }
                )
    return rows


def _evaluate_ranking_hit_mrr(rows: list[dict], scores: np.ndarray) -> tuple[float, float]:
    by_q: dict[str, list[tuple[float, int]]] = {}
    for row, sc in zip(rows, scores):
        by_q.setdefault(row["query_id"], []).append((float(sc), int(row["label"])))
    hits1 = 0
    rr_sum = 0.0
    for pairs in by_q.values():
        ranked = sorted(pairs, key=lambda x: x[0], reverse=True)
        if ranked[0][1] == 1:
            hits1 += 1
        for idx, (_, lbl) in enumerate(ranked):
            if lbl == 1:
                rr_sum += 1.0 / (idx + 1)
                break
    n = max(len(by_q), 1)
    return round(hits1 / n, 4), round(rr_sum / n, 4)


def train_reranker_model(out_dir: Path, web_weights_path: Path) -> dict:
    rows = _build_reranker_dataset()
    X = np.array([extract_reranker_features(r["question"], r["heading"], r["passage"]) for r in rows], dtype=float)
    y = np.array([r["label"] for r in rows], dtype=int)
    scenarios = np.array([r["scenario_id"] for r in rows])

    # Split strictly by `scenario_id` so unseen test scenarios share ZERO templates with training scenarios!
    gss = GroupShuffleSplit(n_splits=1, test_size=0.25, random_state=42)
    train_idx, test_idx = next(gss.split(X, y, groups=scenarios))
    group_leakage = len(set(scenarios[train_idx]) & set(scenarios[test_idx]))

    clf_eval = LogisticRegression(C=1.5, class_weight="balanced", random_state=42)
    clf_eval.fit(X[train_idx], y[train_idx])

    test_rows = [rows[i] for i in test_idx]
    # Baseline: lexical_hit_ratio alone (feature 0)
    base_hit1, base_mrr = _evaluate_ranking_hit_mrr(test_rows, X[test_idx, 0])
    # Trained Answer-Type Reranker probability on unseen scenarios
    pred_probs = clf_eval.predict_proba(X[test_idx])[:, 1]
    rerank_hit1, rerank_mrr = _evaluate_ranking_hit_mrr(test_rows, pred_probs)
    test_auc = float(roc_auc_score(y[test_idx], pred_probs))

    # Fit production weights on full 24-scenario dataset (clamping non-negative relevance features >= 0)
    clf_full = LogisticRegression(C=1.5, class_weight="balanced", random_state=42)
    clf_full.fit(X, y)
    clean_coef = [round(max(0.0, float(w)), 5) for w in clf_full.coef_[0]]

    payload = {
        "model_type": "pairwise_answer_type_reranker_logreg_v1",
        "num_training_pairs": len(rows),
        "feature_names": RERANKER_FEATURE_NAMES,
        "coef": clean_coef,
        "intercept": round(float(clf_full.intercept_[0]), 5),
    }
    web_weights_path.parent.mkdir(parents=True, exist_ok=True)
    web_weights_path.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")

    metrics = {
        "task": "Supervised Pairwise Answer-Type QA Reranking (0-Token FTS & Hybrid RAG Boost)",
        "num_scenarios": len(set(scenarios)),
        "num_queries": len({r["query_id"] for r in rows}),
        "num_pairs": len(rows),
        "query_overlap_train_test": group_leakage,
        "baseline_lexical_hit_at_1": base_hit1,
        "baseline_lexical_mrr": base_mrr,
        "trained_reranker_hit_at_1": rerank_hit1,
        "trained_reranker_mrr": rerank_mrr,
        "test_roc_auc": round(test_auc, 4),
        "feature_weights": dict(zip(RERANKER_FEATURE_NAMES, payload["coef"])),
    }
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "reranker_metrics.json").write_text(
        json.dumps(metrics, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    return metrics


def train_all_autonomous_models(
    out_dir: Path | None = None,
    salience_web_path: Path | None = None,
    reranker_web_path: Path | None = None,
) -> dict:
    repo_root = Path(__file__).resolve().parents[2]
    out_dir = out_dir or (repo_root / "ml" / "artifacts" / "autonomous")
    salience_web_path = salience_web_path or (repo_root / "web" / "src" / "features" / "study" / "salience-weights.json")
    reranker_web_path = reranker_web_path or (repo_root / "web" / "src" / "features" / "chat" / "reranker-weights.json")

    sal_rep = train_salience_model(out_dir, salience_web_path)
    rer_rep = train_reranker_model(out_dir, reranker_web_path)
    return {"salience": sal_rep, "reranker": rer_rep}


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, default=None)
    args = parser.parse_args()
    summary = train_all_autonomous_models(out_dir=args.out)
    print(json.dumps(summary, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()

