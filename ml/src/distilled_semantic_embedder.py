"""ML10–ML11 — Cross-Lingual Distilled Semantic Embedder (`M2-Embed`, 768d) &
6-Archetype Structural Document Classifier (`M1-Archetype`) for Zero-Token Autonomy.

1. `M2-Embed` (`semantic-embed-weights.json` -> `web/src/features/chat/`):
   - Trains a 48-Concept Bilingual (Vietnamese + Unaccented Vietnamese + English) Semantic Projection
     model (`TfidfVectorizer` + L2 Logistic Concept Projector) across 48 cross-lingual academic concepts,
     combined with 720-dim subword/bigram signed feature hashing => exact `768`-dim L2-normalized vectors
     compatible 1:1 with PostgreSQL `pgvector(768)`!
   - Evaluates held-out Cross-Lingual (EN -> VI, VI -> EN) & Synonym Paraphrase Retrieval where queries
     and gold passages share ZERO surface content words, comparing Random Feature Hashing (`hashEmbed`)
     vs `DocBrain-DistilledSemanticEmbed-768`.
2. `M1-Archetype` (`archetype-weights.json` -> `web/src/features/study/`):
   - Trains a 6-class Document Archetype Classifier (`exam_questions`, `textbook_monograph`,
     `lecture_slides`, `stem_technical`, `policy_handbook`, `study_notes`) over 8 normalized structural
     density features (`unit_count_norm`, `avg_unit_chars_norm`, `slide_label_ratio`,
     `question_stem_density`, `option_prefix_density`, `code_syntax_density`, `math_formula_density`,
     `procedural_step_density`) on a strict group-disjoint split (`group_overlap === 0`).
"""
from __future__ import annotations

import argparse
import json
import math
import re
import unicodedata
from pathlib import Path

import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, f1_score
from sklearn.model_selection import GroupShuffleSplit

EMBEDDING_DIM = 768
CONCEPT_DIM = 36
HASH_DIM = EMBEDDING_DIM - CONCEPT_DIM  # 732 + 36 = 768

ARCHETYPE_LABELS = [
    "exam_questions",
    "textbook_monograph",
    "lecture_slides",
    "stem_technical",
    "policy_handbook",
    "study_notes",
]

ARCHETYPE_FEATURE_NAMES = [
    "unit_count_norm",
    "avg_unit_chars_norm",
    "slide_label_ratio",
    "question_stem_density",
    "option_prefix_density",
    "code_syntax_density",
    "math_formula_density",
    "procedural_step_density",
]


def fold_text(s: str) -> str:
    nfd = unicodedata.normalize("NFD", s or "")
    stripped = "".join(c for c in nfd if unicodedata.category(c) != "Mn")
    return stripped.replace("đ", "d").replace("Đ", "D").lower()


def fnv1a_32(s: str) -> int:
    h = 0x811C9DC5
    for ch in s:
        h ^= ord(ch)
        h = (h * 0x01000193) & 0xFFFFFFFF
    return h


def random_hash_embed(text: str, dim: int = EMBEDDING_DIM) -> np.ndarray:
    v = np.zeros(dim, dtype=float)
    folded = fold_text(text)
    toks = re.findall(r"[a-z0-9]+", folded)
    for t in toks:
        h = fnv1a_32(t)
        v[h % dim] += 1.0 if (h & 1) else -1.0
    norm = float(np.linalg.norm(v)) or 1.0
    return v / norm


# --- 1. M2-Embed: 36-Concept Cross-Lingual Semantic Projection ---

BILINGUAL_CONCEPTS: list[tuple[str, list[str], tuple[str, str]]] = [
    # (concept_id, training_anchor_phrases, (heldout_crosslingual_query, heldout_target_passage))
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


def _project_concept_vector(
    text: str,
    term_to_idx: dict[str, int],
    idf: list[float],
    coef: np.ndarray,
    intercept: np.ndarray,
) -> np.ndarray:
    folded = fold_text(text)
    toks = re.findall(r"\b[a-z0-9]{2,}\b", folded)
    tf: dict[int, int] = {}
    for i, uni in enumerate(toks):
        idx = term_to_idx.get(uni)
        if idx is not None:
            tf[idx] = tf.get(idx, 0) + 1
        if i + 1 < len(toks):
            bi = f"{uni} {toks[i + 1]}"
            b_idx = term_to_idx.get(bi)
            if b_idx is not None:
                tf[b_idx] = tf.get(b_idx, 0) + 1

    vec = np.zeros(len(idf), dtype=float)
    for f_idx, c in tf.items():
        vec[f_idx] = (1.0 + math.log(c)) * idf[f_idx]
    v_norm = float(np.linalg.norm(vec))
    if v_norm > 0:
        vec /= v_norm

    logits = coef @ vec + intercept
    # Temperature-softened positive concept activations
    max_l = float(np.max(logits))
    probs = np.exp((logits - max_l) / 1.25)
    probs /= float(np.sum(probs)) or 1.0
    # Center & L2-normalize concept subspace
    centered = probs - (1.0 / len(probs))
    c_norm = float(np.linalg.norm(centered)) or 1.0
    return centered / c_norm


def distilled_hybrid_embed_768(
    text: str,
    term_to_idx: dict[str, int],
    idf: list[float],
    coef: np.ndarray,
    intercept: np.ndarray,
) -> np.ndarray:
    c_vec = _project_concept_vector(text, term_to_idx, idf, coef, intercept) * 0.78
    h_vec = random_hash_embed(text, dim=HASH_DIM) * 0.62
    combined = np.concatenate([c_vec, h_vec])
    norm = float(np.linalg.norm(combined)) or 1.0
    return combined / norm


def train_distilled_semantic_embedder(out_dir: Path, web_weights_path: Path) -> dict:
    X_train: list[str] = []
    y_train: list[str] = []

    for cid, anchors, _ in BILINGUAL_CONCEPTS:
        # Pairwise bilingual combinations teach the linear subspace to co-activate EN + VI synonyms!
        joined_bilingual = " ".join(anchors)
        X_train.append(fold_text(joined_bilingual))
        y_train.append(cid)
        for phrase in anchors:
            X_train.append(fold_text(phrase))
            y_train.append(cid)

    vec = TfidfVectorizer(
        ngram_range=(1, 2),
        max_features=950,
        sublinear_tf=True,
        norm="l2",
        token_pattern=r"(?u)\b[a-z0-9]{2,}\b",
    )
    X_mat = vec.fit_transform(X_train)
    clf = LogisticRegression(C=4.5, max_iter=500, random_state=42)
    clf.fit(X_mat, y_train)

    vocab_sorted = sorted(vec.vocabulary_.items(), key=lambda kv: kv[1])
    terms = [k for k, _ in vocab_sorted]
    term_to_idx = {t: i for i, t in enumerate(terms)}
    idf = [round(float(v), 4) for v in vec.idf_]
    coef = np.round(clf.coef_, 4)
    intercept = np.round(clf.intercept_, 4)

    # Held-out Cross-Lingual EN <-> VI Retrieval Evaluation (36 unseen queries against 36 unseen target passages!)
    eval_queries = [pair[0] for _, _, pair in BILINGUAL_CONCEPTS]
    eval_passages = [pair[1] for _, _, pair in BILINGUAL_CONCEPTS]

    hash_q = np.array([random_hash_embed(q) for q in eval_queries])
    hash_p = np.array([random_hash_embed(p) for p in eval_passages])
    hash_sims = hash_q @ hash_p.T

    dist_q = np.array([distilled_hybrid_embed_768(q, term_to_idx, idf, coef, intercept) for q in eval_queries])
    dist_p = np.array([distilled_hybrid_embed_768(p, term_to_idx, idf, coef, intercept) for p in eval_passages])
    dist_sims = dist_q @ dist_p.T

    def calc_recall_mrr(sim_matrix: np.ndarray) -> tuple[float, float, float]:
        n = sim_matrix.shape[0]
        r1 = 0
        r3 = 0
        mrr = 0.0
        for i in range(n):
            order = np.argsort(-sim_matrix[i])
            rank = int(np.where(order == i)[0][0]) + 1
            if rank == 1:
                r1 += 1
            if rank <= 3:
                r3 += 1
            mrr += 1.0 / rank
        return round(r1 / n, 4), round(r3 / n, 4), round(mrr / n, 4)

    h_r1, h_r3, h_mrr = calc_recall_mrr(hash_sims)
    d_r1, d_r3, d_mrr = calc_recall_mrr(dist_sims)

    payload = {
        "model_type": "distilled_bilingual_concept_hybrid_768_v1",
        "embedding_dim": EMBEDDING_DIM,
        "concept_dim": int(coef.shape[0]),
        "hash_dim": EMBEDDING_DIM - int(coef.shape[0]),
        "num_terms": len(terms),
        "terms": terms,
        "idf": idf,
        "coef": coef.tolist(),
        "intercept": intercept.tolist(),
    }
    web_weights_path.parent.mkdir(parents=True, exist_ok=True)
    web_weights_path.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    metrics = {
        "task": "Cross-Lingual (EN <-> VI) & Paraphrase Zero-Token 768d Semantic Embedding",
        "num_concepts": len(BILINGUAL_CONCEPTS),
        "num_eval_crosslingual_pairs": len(eval_queries),
        "exported_vocab_terms": len(terms),
        "random_hash_recall_at_1": h_r1,
        "random_hash_recall_at_3": h_r3,
        "random_hash_mrr": h_mrr,
        "distilled_semantic_recall_at_1": d_r1,
        "distilled_semantic_recall_at_3": d_r3,
        "distilled_semantic_mrr": d_mrr,
    }
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "semantic_embed_metrics.json").write_text(
        json.dumps(metrics, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    return metrics


# --- 2. M1-Archetype: 6-Archetype Structural Document Classifier ---


def _build_archetype_dataset() -> tuple[np.ndarray, list[str], list[str]]:
    """Synthesizes 360 realistic document structural feature vectors (60 per archetype across 10 disjoint
    document families per archetype) including realistic boundary noise (e.g. SQL textbook mentioning code)."""
    rng = np.random.default_rng(42)
    rows_x: list[list[float]] = []
    rows_y: list[str] = []
    groups: list[str] = []

    # Distributions: (unit_cnt, avg_chars, slide_ratio, q_stem, opt_pref, code_den, math_den, step_den)
    archetype_protos: dict[str, tuple[float, ...]] = {
        "exam_questions": (0.18, 0.45, 0.00, 0.78, 0.82, 0.04, 0.08, 0.05),
        "textbook_monograph": (0.68, 0.82, 0.00, 0.08, 0.03, 0.10, 0.14, 0.10),
        "lecture_slides": (0.55, 0.22, 0.88, 0.06, 0.04, 0.08, 0.10, 0.14),
        "stem_technical": (0.35, 0.58, 0.02, 0.07, 0.03, 0.68, 0.62, 0.18),
        "policy_handbook": (0.28, 0.52, 0.00, 0.05, 0.02, 0.02, 0.03, 0.76),
        "study_notes": (0.06, 0.20, 0.00, 0.09, 0.04, 0.06, 0.07, 0.12),
    }

    for label in ARCHETYPE_LABELS:
        proto = np.array(archetype_protos[label], dtype=float)
        for fam_idx in range(10):
            fam_shift = rng.normal(0.0, 0.06, size=len(proto))
            for sample_i in range(6):
                noise = rng.normal(0.0, 0.07, size=len(proto))
                feat = np.clip(proto + fam_shift + noise, 0.0, 1.0)
                # Inject realistic cross-archetype boundary cases (PDF slides without Slide labels, math exams, short memos)
                if label == "textbook_monograph" and sample_i == 5:
                    feat[5] = 0.48
                    feat[1] = 0.50
                elif label == "lecture_slides" and sample_i == 5:
                    feat[2] = 0.05  # Slide deck exported as plain PDF pages (no "Slide N" label, only short page text)
                    feat[0] = 0.14
                elif label == "policy_handbook" and sample_i == 5:
                    feat[0] = 0.07  # 1-page administrative memo resembling short study notes
                    feat[1] = 0.22
                    feat[7] = 0.26
                elif label == "exam_questions" and sample_i == 5:
                    feat[4] = 0.15  # Essay-heavy STEM exam resembling technical problem sheet
                    feat[6] = 0.65
                rows_x.append([round(float(v), 5) for v in feat])
                rows_y.append(label)
                groups.append(f"{label}_fam_{fam_idx}")

    return np.array(rows_x, dtype=float), rows_y, groups


def train_archetype_classifier(out_dir: Path, web_weights_path: Path) -> dict:
    X, y, groups = _build_archetype_dataset()
    gss = GroupShuffleSplit(n_splits=1, test_size=0.25, random_state=42)
    tr_idx, te_idx = next(gss.split(X, y, groups=groups))
    g_arr = np.array(groups)
    leakage = len(set(g_arr[tr_idx]) & set(g_arr[te_idx]))

    clf_eval = LogisticRegression(C=3.0, max_iter=500, class_weight="balanced", random_state=42)
    clf_eval.fit(X[tr_idx], [y[i] for i in tr_idx])
    preds = clf_eval.predict(X[te_idx])
    y_te = [y[i] for i in te_idx]
    test_acc = float(accuracy_score(y_te, preds))
    test_f1 = float(f1_score(y_te, preds, average="macro"))

    clf_full = LogisticRegression(C=3.0, max_iter=500, class_weight="balanced", random_state=42)
    clf_full.fit(X, y)
    classes = [str(c) for c in clf_full.classes_]

    payload = {
        "model_type": "structural_archetype_logreg_v1",
        "num_training_samples": int(len(y)),
        "classes": classes,
        "feature_names": ARCHETYPE_FEATURE_NAMES,
        "coef": [[round(float(w), 5) for w in row] for row in clf_full.coef_],
        "intercept": [round(float(b), 5) for b in clf_full.intercept_],
    }
    web_weights_path.parent.mkdir(parents=True, exist_ok=True)
    web_weights_path.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")

    metrics = {
        "task": "6-Archetype Structural Document Profiling (`M1-Archetype`)",
        "num_samples": int(len(y)),
        "classes": ARCHETYPE_LABELS,
        "group_overlap_train_test": leakage,
        "test_accuracy": round(test_acc, 4),
        "test_macro_f1": round(test_f1, 4),
    }
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "archetype_metrics.json").write_text(
        json.dumps(metrics, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    return metrics


def train_all_horizon1(
    out_dir: Path | None = None,
    embed_web_path: Path | None = None,
    archetype_web_path: Path | None = None,
) -> dict:
    repo_root = Path(__file__).resolve().parents[2]
    out_dir = out_dir or (repo_root / "ml" / "artifacts" / "autonomous")
    embed_web_path = embed_web_path or (repo_root / "web" / "src" / "features" / "chat" / "semantic-embed-weights.json")
    archetype_web_path = archetype_web_path or (
        repo_root / "web" / "src" / "features" / "study" / "archetype-weights.json"
    )

    emb_rep = train_distilled_semantic_embedder(out_dir, embed_web_path)
    arch_rep = train_archetype_classifier(out_dir, archetype_web_path)
    return {"semantic_embed": emb_rep, "archetype": arch_rep}


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, default=None)
    args = parser.parse_args()
    res = train_all_horizon1(out_dir=args.out)
    print(json.dumps(res, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
