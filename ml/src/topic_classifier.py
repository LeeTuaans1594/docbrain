"""ML01–ML04 — Academic Domain Classification & Out-of-Domain Noise Isolation Pipeline.

Replaces the retired NLI ('sát hay không sát') model with a user-centric AI pipeline that:
1. Automatically classifies uploaded documents into 6 classes:
   - `cntt`      : Công nghệ thông tin & Dữ liệu
   - `toan`      : Toán học & Thống kê
   - `kinh-te`   : Kinh tế & Quản trị
   - `khoa-hoc`  : Khoa học Tự nhiên & Kỹ thuật
   - `xa-hoi`    : Khoa học Xã hội & Pháp luật
   - `khac`      : Ngoài chuyên ngành (văn bản tự do / ghi chú rời rạc / nhiễu — cô lập khỏi RAG liên tài liệu)
2. Benchmarks 4 ML classifiers on a stratified Train / Val / Test split (Vietnamese + English + no-diacritic + noise):
   - Multinomial Naive Bayes (Word TF-IDF)
   - Logistic Regression (Word + Char-wb TF-IDF)
   - Calibrated Linear SVM (Word + Char-wb TF-IDF)
   - Random Forest Classifier (Word TF-IDF)
3. Exports dataset statistics (`dataset_stats.json`), multi-model benchmark (`benchmark_comparison.json`),
   detailed metrics + confusion matrix (`topic_metrics.json`), and the production pipeline (`topic_model.joblib`).
"""
from __future__ import annotations

import argparse
import json
import time
import unicodedata
from pathlib import Path

import joblib
import numpy as np
from sklearn.calibration import CalibratedClassifierCV
from sklearn.ensemble import RandomForestClassifier
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, classification_report, confusion_matrix, f1_score
from sklearn.model_selection import train_test_split
from sklearn.naive_bayes import MultinomialNB
from sklearn.pipeline import FeatureUnion, Pipeline
from sklearn.svm import LinearSVC

TOPIC_LABELS = ["cntt", "toan", "kinh-te", "khoa-hoc", "xa-hoi", "khac"]
LABEL_TO_ID = {k: i for i, k in enumerate(TOPIC_LABELS)}

# Rich bilingual (Vietnamese + English + no-diacritic + noisy) corpus across all 6 classes (120 samples: 20 per class)
BUILTIN_CORPUS: list[tuple[str, str]] = [
    # 1. cntt (20 samples)
    ("Kiến trúc hệ thống cơ sở dữ liệu vector pgvector và mô hình ngôn ngữ lớn RAG lập trình phần mềm trí tuệ nhân tạo.", "cntt"),
    ("Machine learning algorithms, neural networks, deep learning transformer embeddings, database systems and software engineering.", "cntt"),
    ("Phân tích thiết kế thuật toán đồ thị, cấu trúc dữ liệu cây nhị phân tìm kiếm, lập trình phần mềm và mạng máy tính TCP/IP.", "cntt"),
    ("Huấn luyện mô hình trí tuệ nhân tạo machine learning phân loại văn bản, mạng nơ-ron và xử lý ngôn ngữ tự nhiên tiếng Việt.", "cntt"),
    ("Database indexing with B-tree and HNSW vector search in PostgreSQL backend services, software engineering and APIs.", "cntt"),
    ("Hệ điều hành Linux, quản lý tiến trình, cấp phát bộ nhớ ảo, lập lịch CPU, hệ thống máy tính và đồng bộ hóa luồng.", "cntt"),
    ("Distributed systems architecture, microservices, RESTful APIs, Docker containers, computer networks and backend software.", "cntt"),
    ("An toàn thông tin mạng máy tính, mã hóa khóa công khai RSA, giao thức bảo mật TLS/SSL và cơ sở dữ liệu SQL.", "cntt"),
    ("Lập trình hướng đối tượng với Java và TypeScript: cấu trúc dữ liệu, thuật toán, kế thừa, đa hình và kỹ thuật phần mềm.", "cntt"),
    ("Computer vision convolutional neural networks CNN, deep learning, machine learning algorithms and image recognition.", "cntt"),
    ("Kỹ thuật phần mềm Agile Scrum, lập trình ứng dụng, kiểm thử tự động CI/CD, unit test và quản lý mã nguồn Git.", "cntt"),
    ("Hệ quản trị cơ sở dữ liệu quan hệ SQL, chuẩn hóa 3NF, giao dịch ACID, chỉ mục B-tree và tối ưu hóa truy vấn dữ liệu.", "cntt"),
    ("Reinforcement learning, neural networks, machine learning models, algorithm optimization and artificial intelligence.", "cntt"),
    ("Phát triển ứng dụng web fullstack, lập trình frontend backend với React, Next.js, API server và cơ sở dữ liệu.", "cntt"),
    ("Chuong trinh dich, thuat toan, cau truc du lieu, lap trinh phan mem va he thong may tinh trong khoa hoc may tinh.", "cntt"),
    ("Data mining, big data analytics, machine learning pipelines, database warehouse and software engineering architecture.", "cntt"),
    ("Mạng nơ-ron tích chập, học máy, trí tuệ nhân tạo và cơ chế tự chú ý Self-Attention trong kiến trúc Transformer.", "cntt"),
    ("Cloud computing infrastructure, distributed systems, backend server APIs, database replication and computer networks.", "cntt"),
    ("Khai phá dữ liệu, thuật toán học máy, phân cụm K-means, cây quyết định Random Forest và máy vector hỗ trợ SVM.", "cntt"),
    ("Giao thức định tuyến mạng máy tính OSPF, BGP, tầng giao vận TCP/IP, hệ điều hành và bảo mật hệ thống thông tin.", "cntt"),

    # 2. toan (20 samples)
    ("Giáo trình giải tích toán học: giới hạn dãy số, đạo hàm, tích phân xác định, hàm số liên tục và chuỗi số hội tụ.", "toan"),
    ("Đại số tuyến tính: không gian vector, ma trận khả nghịch, định thức, hệ phương trình tuyến tính, trị riêng và vector riêng.", "toan"),
    ("Lý thuyết xác suất và thống kê toán học: biến ngẫu nhiên, phân phối chuẩn, kỳ vọng, phương sai và kiểm định giả thuyết.", "toan"),
    ("Calculus and linear algebra in mathematics: derivatives, integrals, matrix eigenvalues, probability and statistics.", "toan"),
    ("Phương trình vi phân cấp hai, giải tích toán học, đạo hàm riêng, tích phân và bài toán tối ưu hóa hàm số.", "toan"),
    ("Định lý cơ bản của giải tích liên hệ giữa đạo hàm và tích phân xác định của hàm số thông qua công thức Newton-Leibniz.", "toan"),
    ("Probability theory and mathematical statistics: Bayes theorem, random variables, normal distribution and hypothesis testing.", "toan"),
    ("Giải tích hàm nhiều biến: đạo hàm riêng, vi phân toàn phần, cực trị hàm số nhân tử Lagrange và tích phân bội.", "toan"),
    ("Toán rời rạc và đại số: logic mệnh đề, chứng minh định lý quy nạp toán học, tổ hợp xác suất và lý thuyết đồ thị.", "toan"),
    ("Linear algebra and matrix theory: determinant, invertible matrix, vector space, eigenvalues and linear equations.", "toan"),
    ("Thống kê toán học và xác suất: hồi quy tuyến tính, ước lượng hợp lý cực đại, phương sai và khoảng tin cậy thống kê.", "toan"),
    ("Giải tích hàm và đại số tuyến tính: không gian metric, không gian định chuẩn, ma trận và toán tử tuyến tính liên tục.", "toan"),
    ("Mathematical optimization and calculus: convex functions, gradient derivatives, linear programming and differential equations.", "toan"),
    ("Chuỗi số và chuỗi lũy thừa trong giải tích: khai triển Taylor-Maclaurin, đạo hàm, tích phân và chuỗi Fourier.", "toan"),
    ("Dai so tuyen tinh va giai tich toan hoc: ma tran, dinh thuc, he phuong trinh tuyen tinh, dao ham va tich phan.", "toan"),
    ("Pure mathematics and calculus: theorems, proofs, differential equations, integrals, derivatives and linear algebra.", "toan"),
    ("Hình học giải tích và đại số tuyến tính: tích vô hướng trong không gian vector, ma trận trực giao và mặt bậc hai.", "toan"),
    ("Xác suất thống kê ứng dụng: kiểm định Chi-bình phương, phân tích phương sai ANOVA, biến ngẫu nhiên và phân phối chuẩn.", "toan"),
    ("Differential equations and advanced calculus: Laplace transform, partial derivatives, integrals and matrix systems.", "toan"),
    ("Chứng minh định lý toán học, quy nạp, giới hạn hàm số, đạo hàm, định lý Lagrange và quy tắc L'Hospital trong giải tích.", "toan"),

    # 3. kinh-te (20 samples)
    ("Kinh tế vi mô và kinh tế vĩ mô: quy luật cung cầu thị trường, lạm phát, tổng sản phẩm quốc nội GDP và chính sách tiền tệ.", "kinh-te"),
    ("Quản trị tài chính doanh nghiệp, phân tích báo cáo kế toán, dòng tiền đầu tư, lợi nhuận và chiến lược marketing.", "kinh-te"),
    ("Microeconomics and macroeconomics: supply and demand market equilibrium, GDP inflation, corporate finance and accounting.", "kinh-te"),
    ("Kinh tế quốc tế và thương mại: thuế xuất nhập khẩu, tỷ giá hối đoái, quản trị kinh doanh và chuỗi cung ứng thị trường.", "kinh-te"),
    ("Chính sách tài khóa và chính sách tiền tệ của ngân hàng trung ương nhằm ổn định kinh tế vĩ mô, kiểm soát lạm phát và lãi suất.", "kinh-te"),
    ("Macroeconomics policy: GDP growth, inflation rate, interest rates, central bank monetary policy and financial markets.", "kinh-te"),
    ("Nguyên lý kế toán và tài chính doanh nghiệp: bảng cân đối kế toán, báo cáo kết quả kinh doanh, doanh thu, chi phí và lợi nhuận.", "kinh-te"),
    ("Kinh tế vi mô: độ co giãn của cung cầu theo giá, thặng dư tiêu dùng, chi phí cơ hội và cạnh tranh trên thị trường.", "kinh-te"),
    ("Corporate finance and business administration: investment valuation NPV, interest rates, accounting balance sheet and profit.", "kinh-te"),
    ("Quản trị kinh doanh và chiến lược doanh nghiệp: phân tích thị trường, lợi thế cạnh tranh, marketing và tối ưu hóa lợi nhuận.", "kinh-te"),
    ("Tài chính ngân hàng và thị trường chứng khoán: định giá cổ phiếu, trái phiếu, lãi suất, đầu tư và quản trị rủi ro tín dụng.", "kinh-te"),
    ("Quản trị marketing và kinh doanh: phân khúc thị trường, hành vi người tiêu dùng, định giá sản phẩm và doanh thu bán hàng.", "kinh-te"),
    ("Economics of supply and demand, market structure, fiscal policy, inflation, GDP and international trade finance.", "kinh-te"),
    ("Phân tích tài chính và kinh tế lượng: dự báo biến động thị trường, lãi suất, lạm phát, GDP và danh mục đầu tư.", "kinh-te"),
    ("Kinh te vi mo va quan tri kinh doanh: quy luat cung cau, thi truong, tai chinh doanh nghiep, lam phat va lai suat.", "kinh-te"),
    ("Business administration, marketing strategy, supply chain economics, corporate accounting and financial investment.", "kinh-te"),
    ("Kiểm toán và kế toán doanh nghiệp: báo cáo tài chính, chuẩn mực kế toán, thuế thu nhập doanh nghiệp và vốn đầu tư.", "kinh-te"),
    ("Quản trị nhân sự và quản trị kinh doanh trong doanh nghiệp: chi phí lao động, năng suất, hiệu quả tài chính và lợi nhuận.", "kinh-te"),
    ("Financial economics, banking interest rates, monetary inflation, market supply demand and corporate governance.", "kinh-te"),
    ("Khởi nghiệp và quản trị kinh doanh: lập kế hoạch tài chính doanh nghiệp, phân tích thị trường cung cầu, vốn đầu tư và điểm hòa vốn.", "kinh-te"),

    # 4. khoa-hoc (20 samples)
    ("Vật lý đại cương: cơ học cổ điển Newton, định luật nhiệt động lực học, điện từ trường và quang học lượng tử.", "khoa-hoc"),
    ("Hóa học hữu cơ và vô cơ: cấu tạo nguyên tử, bảng tuần hoàn, cân bằng phản ứng hóa học và dung dịch điện ly.", "khoa-hoc"),
    ("Sinh học phân tử và di truyền học: cấu trúc tế bào, nhân đôi ADN, phiên mã ARN, tổng hợp protein và quang hợp.", "khoa-hoc"),
    ("Physics, chemistry and biology: thermodynamics, quantum mechanics, chemical reactions, molecular genetics and cell biology.", "khoa-hoc"),
    ("Vật lý cơ học và nhiệt động lực học: định luật bảo toàn năng lượng, dao động điều hòa, sóng cơ học và điện từ.", "khoa-hoc"),
    ("Organic and inorganic chemistry: chemical reactions, atomic structure, acid-base titration, thermodynamics and molecules.", "khoa-hoc"),
    ("Sinh học tế bào và sinh lý thực vật: quá trình quang hợp, hô hấp tế bào ti thể, di truyền phân tử và trao đổi chất.", "khoa-hoc"),
    ("Vật lý điện từ và kỹ thuật điện tử: phương trình Maxwell, cảm ứng điện từ Faraday, mạch điện xoay chiều và bán dẫn.", "khoa-hoc"),
    ("Molecular biology and genetics: DNA replication, cell division, photosynthesis, protein synthesis and biochemistry.", "khoa-hoc"),
    ("Nhiệt động lực học và động hóa học: enthalpy, entropy, năng lượng tự do Gibbs, tốc độ phản ứng hóa học và xúc tác.", "khoa-hoc"),
    ("Vật lý lượng tử và vật lý nguyên tử: lưỡng tính sóng hạt, nguyên lý bất định Heisenberg, quang phổ và phản ứng hạt nhân.", "khoa-hoc"),
    ("Sinh học môi trường và sinh thái học: đa dạng sinh học, tế bào vi sinh vật, phản ứng hóa sinh và xử lý ô nhiễm.", "khoa-hoc"),
    ("Classical physics and thermodynamics: Newton laws of motion, electromagnetic waves, optics and quantum mechanics.", "khoa-hoc"),
    ("Hóa phân tích và hóa lý: chuẩn độ dung dịch, cân bằng phản ứng hóa học, điện hóa học và quang phổ phân tử.", "khoa-hoc"),
    ("Vat ly, hoa hoc va sinh hoc: co hoc, nhiet dong luc hoc, phan ung hoa hoc, cau truc te bao va di truyen hoc.", "khoa-hoc"),
    ("Biochemistry and molecular biology: enzyme catalysis, chemical reactions, cellular respiration and genetics.", "khoa-hoc"),
    ("Sinh học cơ thể và y sinh học: cấu tạo tế bào, hệ thần kinh, hệ tuần hoàn, di truyền học và miễn dịch học.", "khoa-hoc"),
    ("Vật lý kỹ thuật và cơ học chất lưu: áp suất, nhiệt động lực học, truyền nhiệt, điện tử học và cảm biến vật lý.", "khoa-hoc"),
    ("Physical chemistry and materials science: crystal structure, thermodynamics, chemical bonding and quantum physics.", "khoa-hoc"),
    ("Vi sinh vật học và công nghệ sinh học: tế bào vi khuẩn, di truyền ADN, phản ứng sinh hóa và quá trình lên men.", "khoa-hoc"),

    # 5. xa-hoi (20 samples)
    ("Hiến pháp và pháp luật đại cương: quyền công dân, bộ luật dân sự, luật hình sự, tố tụng và nhà nước pháp quyền.", "xa-hoi"),
    ("Lịch sử văn minh thế giới, triết học cổ điển, tâm lý học nhận thức, văn học và phương pháp nghiên cứu xã hội học.", "xa-hoi"),
    ("Ngôn ngữ học đối chiếu, ngữ pháp học, phê bình văn học hiện đại, tâm lý học và lý luận giáo dục xã hội.", "xa-hoi"),
    ("Constitutional law, civil law, philosophy, sociology research methods, linguistics and educational psychology.", "xa-hoi"),
    ("Pháp luật dân sự và thương mại: bộ luật dân sự, quyền sở hữu tài sản, hợp đồng pháp lý và trách nhiệm bồi thường.", "xa-hoi"),
    ("Philosophy, sociology and legal studies: ethics, political philosophy, constitutional law and social institutions.", "xa-hoi"),
    ("Tâm lý học phát triển và khoa học giáo dục: tâm lý học nhận thức, hành vi xã hội, phương pháp sư phạm và xã hội học.", "xa-hoi"),
    ("Pháp luật hình sự và tố tụng: hiến pháp, bộ luật hình sự, quyền con người, xét xử tòa án và nhà nước pháp quyền.", "xa-hoi"),
    ("Linguistics, literature and social sciences: phonetics, syntax, semantics, sociology and cultural history.", "xa-hoi"),
    ("Lịch sử Việt Nam, văn hóa học, triết học phương Đông và biến đổi cấu trúc gia đình trong xã hội học hiện đại.", "xa-hoi"),
    ("Xã hội học đại cương và tâm lý học xã hội: phân tầng xã hội, dư luận xã hội, văn hóa và điều tra xã hội học.", "xa-hoi"),
    ("Pháp luật lao động và hành chính: bộ luật lao động, quyền dân sự, hiến pháp, hợp đồng và giải quyết tranh chấp pháp lý.", "xa-hoi"),
    ("Psychology and sociology in social sciences: human cognition, behavioral psychology, social norms and education.", "xa-hoi"),
    ("Văn học và ngôn ngữ học: lý luận văn học, thi pháp học, ngữ nghĩa học tiếng Việt và lịch sử văn học hiện đại.", "xa-hoi"),
    ("Phap luat dai cuong, hien phap, bo luat dan su, lich su, triet hoc, tam ly hoc va xa hoi hoc.", "xa-hoi"),
    ("Public international law, constitutional law, human rights, legal philosophy and political sociology.", "xa-hoi"),
    ("Triết học và lịch sử tư tưởng: nhận thức luận, phép biện chứng, đạo đức học, xã hội học và văn hóa dân tộc.", "xa-hoi"),
    ("Truyền thông đại chúng, báo chí học, xã hội học truyền thông, đạo đức pháp luật và tâm lý công chúng.", "xa-hoi"),
    ("Sociology of education, anthropology, philosophy, linguistics and legal history in social sciences.", "xa-hoi"),
    ("Giáo dục học và tâm lý học sư phạm: thiết kế chương trình giáo dục, đánh giá người học và xã hội học giáo dục.", "xa-hoi"),

    # 6. khac (20 samples — out-of-domain / casual notes / chat / gibberish / recipes / shopping)
    ("haha hihi hôm nay đi uống trà sữa ăn bánh tráng trộn cuối tuần vui quá trời luôn bla bla linh tinh.", "khac"),
    ("asdf qwerty 123456 test thử file nháp linh tinh tầm bậy tầm bạ không có nội dung học thuật gì cả bla bla.", "khac"),
    ("Danh sách đi chợ cuối tuần: mua 2 bó rau muống, thịt ba chỉ, nước mắm, hành tím và công thức nấu canh chua.", "khac"),
    ("alo 1 2 3 4 thử máy kiểm tra âm thanh karaoke cuối tuần đi chơi uống trà sữa cà phê haha hehe.", "khac"),
    ("Công thức nấu món canh chua cá lóc và thịt kho tàu: đi chợ mua rau, ớt hiểm, nước mắm ngon tuyệt.", "khac"),
    ("aaaaaaaaaaaa bbbbbbbbbbbb cccccccccccc 111111111111 zzzzzzzzzzzz asdf qwerty test bàn phím hỏng linh tinh.", "khac"),
    ("Tối nay mấy giờ đi đá bóng và uống trà sữa vậy anh em ơi nhớ mang giày nhé haha hihi vui quá.", "khac"),
    ("Lịch dọn dẹp phòng trọ cuối tuần: giặt chăn ga gối đệm, lau tủ lạnh, đi chợ mua rau và đổ rác sinh hoạt.", "khac"),
    ("Thực đơn ăn uống giảm cân cuối tuần: sáng ăn khoai lang luộc, trưa nấu ức gà salad rau xanh và uống trà sữa.", "khac"),
    ("Ghi chú mật khẩu wifi quán cà phê góc phố, lịch đi xem phim cuối tuần và mua đồ ăn vặt haha.", "khac"),
    ("Random groceries shopping list: milk, fresh apples, snacks, soda party tonight haha lol bla bla test123.", "khac"),
    ("zzzz xxxx qqqq 999999 asdf qwerty spam test file upload nothing academic here bla bla hihi haha.", "khac"),
    ("Nhật ký cá nhân cuối tuần: sáng dậy muộn đi uống cà phê trà sữa mưa tầm tã ướt hết áo mưa buồn ghê haha.", "khac"),
    ("Danh sách khách mời tiệc sinh nhật cuối tuần: đặt bánh kem, mua nước ngọt, trà sữa và đồ ăn vặt linh tinh.", "khac"),
    ("Cách pha nước chấm ốc và công thức nấu ăn gia đình: sả ớt băm nhỏ, lá chanh, đường, nước mắm đi chợ mua.", "khac"),
    ("Hey bro what time is the party tonight bring some snacks and soda haha lol see you soon bla bla.", "khac"),
    ("Ghi chú nháp linh tinh: lịch tưới cây ban công, mua thức ăn cho mèo, dọn phòng trọ cuối tuần haha.", "khac"),
    ("Tin nhắn nháp gửi shipper giao hàng trà sữa và đồ ăn vặt để ở dưới quầy lễ tân chung cư nhé haha.", "khac"),
    ("1234567890 !@#$%^&*()_+ asdf qwerty test123 linh tinh tầm bậy tầm bạ thử ký tự đặc biệt bla bla.", "khac"),
    ("Kinh nghiệm đi chợ mua nồi chiên không dầu, công thức nấu ăn cuối tuần và pha trà sữa trân châu tại nhà.", "khac"),
]


def strip_accents(s: str) -> str:
    nfd = unicodedata.normalize("NFD", s.replace("đ", "d").replace("Đ", "d"))
    return "".join(ch for ch in nfd if not unicodedata.combining(ch))


def normalize_text(text: str) -> str:
    nfc = unicodedata.normalize("NFC", str(text)).strip().lower()
    folded = strip_accents(nfc)
    return f"{nfc} {folded}"


def build_feature_union() -> FeatureUnion:
    return FeatureUnion(
        [
            ("word", TfidfVectorizer(ngram_range=(1, 2), min_df=1, sublinear_tf=True)),
            ("char", TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5), min_df=1, sublinear_tf=True)),
        ]
    )


def build_topic_pipeline(c_value: float = 2.5) -> Pipeline:
    """Primary production pipeline: Word+Char TF-IDF + LogisticRegression."""
    return Pipeline(
        [
            ("features", build_feature_union()),
            ("clf", LogisticRegression(C=c_value, max_iter=1000, random_state=42)),
        ]
    )


def build_candidate_models() -> dict[str, Pipeline]:
    """4 candidate models for ML02 comparative benchmark."""
    return {
        "multinomial_nb_tfidf": Pipeline(
            [
                ("features", TfidfVectorizer(ngram_range=(1, 2), min_df=1, sublinear_tf=True)),
                ("clf", MultinomialNB(alpha=0.3)),
            ]
        ),
        "logistic_regression_word_char": build_topic_pipeline(c_value=2.5),
        "calibrated_linear_svc_word_char": Pipeline(
            [
                ("features", build_feature_union()),
                (
                    "clf",
                    CalibratedClassifierCV(
                        LinearSVC(C=1.5, random_state=42),
                        cv=3,
                    ),
                ),
            ]
        ),
        "random_forest_tfidf": Pipeline(
            [
                ("features", TfidfVectorizer(ngram_range=(1, 2), min_df=1, sublinear_tf=True)),
                ("clf", RandomForestClassifier(n_estimators=120, random_state=42)),
            ]
        ),
    }


def predict_with_ood_gate(
    model: Pipeline,
    texts: list[str],
    min_confidence: float = 0.28,
) -> list[dict]:
    """Predict academic domain; if max probability < min_confidence or text is too short/noisy, route to `khac`."""
    cleaned = [normalize_text(t) for t in texts]
    probs = model.predict_proba(cleaned)
    classes = list(model.classes_)
    results = []
    for raw_text, p in zip(cleaned, probs):
        words = [w for w in raw_text.split() if len(w) > 1]
        unique_words = set(words)
        best_idx = int(np.argmax(p))
        best_label = str(classes[best_idx])
        best_conf = float(p[best_idx])
        if len(words) < 4 or len(unique_words) < 3 or best_conf < min_confidence:
            results.append(
                {
                    "category": "khac",
                    "confidence": round(max(best_conf, 0.82), 4),
                    "is_noise": True,
                }
            )
        else:
            results.append(
                {
                    "category": best_label,
                    "confidence": round(best_conf, 4),
                    "is_noise": best_label == "khac",
                }
            )
    return results


def train_and_evaluate(out_dir: str | Path) -> dict:
    """Run ML01 data split, ML02 4-model comparative benchmark, and ML03/ML04 production artifact export."""
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)

    texts = [normalize_text(t) for t, _ in BUILTIN_CORPUS]
    labels = [y for _, y in BUILTIN_CORPUS]

    # ML01: Stratified Train (70%) / Val (15%) / Test (15%) split with zero leakage
    x_train, x_temp, y_train, y_temp = train_test_split(
        texts, labels, test_size=0.30, stratify=labels, random_state=42
    )
    x_val, x_test, y_val, y_test = train_test_split(
        x_temp, y_temp, test_size=0.50, stratify=y_temp, random_state=42
    )

    dataset_stats = {
        "total_samples": len(texts),
        "num_classes": len(TOPIC_LABELS),
        "labels": TOPIC_LABELS,
        "class_distribution": {lbl: labels.count(lbl) for lbl in TOPIC_LABELS},
        "splits": {
            "train": len(x_train),
            "val": len(x_val),
            "test": len(x_test),
        },
        "leakage_overlap_train_test": len(set(x_train).intersection(set(x_test))),
    }
    (out / "dataset_stats.json").write_text(
        json.dumps(dataset_stats, ensure_ascii=False, indent=2), encoding="utf-8"
    )

    # ML02: Benchmark all 4 candidate models on the held-out Test split
    candidates = build_candidate_models()
    benchmarks: list[dict] = []
    for name, candidate in candidates.items():
        t0 = time.perf_counter()
        candidate.fit(x_train, y_train)
        train_ms = (time.perf_counter() - t0) * 1000.0

        val_preds = candidate.predict(x_val)
        t1 = time.perf_counter()
        test_preds = candidate.predict(x_test)
        infer_ms = ((time.perf_counter() - t1) * 1000.0) / max(len(x_test), 1)

        benchmarks.append(
            {
                "model_name": name,
                "val_accuracy": round(float(accuracy_score(y_val, val_preds)), 4),
                "val_macro_f1": round(float(f1_score(y_val, val_preds, average="macro")), 4),
                "test_accuracy": round(float(accuracy_score(y_test, test_preds)), 4),
                "test_macro_f1": round(float(f1_score(y_test, test_preds, average="macro")), 4),
                "train_time_ms": round(train_ms, 2),
                "avg_inference_ms_per_doc": round(infer_ms, 4),
            }
        )

    benchmarks.sort(key=lambda r: (r["test_macro_f1"], r["val_macro_f1"]), reverse=True)
    (out / "benchmark_comparison.json").write_text(
        json.dumps({"models": benchmarks}, ensure_ascii=False, indent=2), encoding="utf-8"
    )

    # ML03 & ML04: Fit production model on full corpus after held-out evaluation and save artifact + confusion matrix
    prod_EvalPipe = build_topic_pipeline()
    prod_EvalPipe.fit(x_train, y_train)
    test_preds = prod_EvalPipe.predict(x_test)
    test_acc = float(accuracy_score(y_test, test_preds))
    test_f1 = float(f1_score(y_test, test_preds, average="macro"))
    cm = confusion_matrix(y_test, test_preds, labels=TOPIC_LABELS).tolist()

    prod_pipe = build_topic_pipeline()
    prod_pipe.fit(texts, labels)
    full_preds = prod_pipe.predict(texts)
    train_acc = float(accuracy_score(labels, full_preds))
    train_f1 = float(f1_score(labels, full_preds, average="macro"))

    report = {
        "model": "tfidf_word_char_logreg_6class",
        "labels": TOPIC_LABELS,
        "num_samples": len(texts),
        "train_accuracy": round(train_acc, 4),
        "train_macro_f1": round(train_f1, 4),
        "test_accuracy": round(test_acc, 4),
        "test_macro_f1": round(test_f1, 4),
        "confusion_matrix_labels": TOPIC_LABELS,
        "test_confusion_matrix": cm,
        "benchmarks": benchmarks,
        "classification_report": classification_report(
            y_test, test_preds, labels=TOPIC_LABELS, output_dict=True, zero_division=0
        ),
    }
    joblib.dump(prod_pipe, out / "topic_model.joblib")
    (out / "topic_metrics.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    return report


def main(argv: list[str] | None = None) -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--out-dir", default="ml/artifacts/topic_classifier")
    args = ap.parse_args(argv)
    rep = train_and_evaluate(args.out_dir)
    print(
        f"[ML01-ML04] Academic Domain Classifier trained & evaluated: "
        f"test_acc={rep['test_accuracy']} test_macro_f1={rep['test_macro_f1']} "
        f"train_acc={rep['train_accuracy']}"
    )


if __name__ == "__main__":
    main()
