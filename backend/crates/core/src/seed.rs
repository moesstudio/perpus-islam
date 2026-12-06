use crate::arabic::normalize_arabic;
use crate::models::{Author, Book, BookPage, Fan, FaqCategory, FaqItem};

pub struct SeedCatalog {
    pub fans: Vec<Fan>,
    pub authors: Vec<Author>,
    pub books: Vec<Book>,
    pub pages: Vec<BookPage>,
}

struct BookSpec {
    id: &'static str,
    slug: &'static str,
    title_latin: &'static str,
    title_arabic: &'static str,
    author_id: &'static str,
    fan_id: &'static str,
    mazhab: &'static str,
    format_type: &'static str,
    has_makna: bool,
    access_tier: &'static str,
    total_volumes: i32,
    total_pages: i32,
    edition_info: &'static str,
    relation_note: &'static str,
    cover_palette: &'static str,
    read_count: u64,
    sheets: [(&'static str, &'static str, &'static str); 3],
}

pub fn build_seed_catalog() -> SeedCatalog {
    let raw_fans = vec![
        ("fan-fiqih", "fiqih", "Fiqih", 1, "navy"),
        ("fan-hadits", "hadits", "Hadits", 2, "emerald"),
        ("fan-nahwu", "nahwu-sharaf", "Nahwu dan Sharaf", 3, "amber"),
        ("fan-tasawuf", "tasawuf", "Tasawuf", 4, "slate"),
        ("fan-akhlak", "akhlak-adab", "Akhlak dan Adab", 5, "umber"),
        ("fan-tafsir", "tafsir", "Tafsir", 6, "teal"),
        ("fan-tauhid", "tauhid-aqidah", "Tauhid dan Aqidah", 7, "indigo"),
        ("fan-ushul", "ushul-fiqih", "Ushul Fiqih", 8, "bronze"),
        ("fan-ilmu-hadits", "ilmu-hadits", "Ilmu Hadits", 9, "olive"),
        ("fan-balaghah", "balaghah", "Balaghah", 10, "plum"),
    ];

    let raw_authors = vec![
        ("auth-ghazzi", "ibnu-qasim-al-ghazzi", "Imam Ibnu Qasim al-Ghazzi", "الإمام ابن قاسم الغزي", "Ulama fikih mazhab Syafii penulis syarah populer Fathul Qarib al-Mujib yang banyak dikaji di pesantren Nusantara."),
        ("auth-malibari", "zainuddin-al-malibari", "Syekh Zainuddin al-Malibari", "الشيخ زين الدين المليباري", "Ahli fikih terkemuka dari Malabar India, penyusun Qurratul Ain beserta syarahnya Fathul Muin."),
        ("auth-dimyathi", "sayyid-bakri-syatha", "Sayyid Bakri Syatha ad-Dimyathi", "السيد بكري شطا الدمياطي", "Ulama Haramain penyusun Hasyiyah Ianatuth Thalibin atas kitab Fathul Muin."),
        ("auth-ghazali", "imam-al-ghazali", "Imam Abu Hamid al-Ghazali", "الإمام أبو حامد الغزالي", "Hujjatul Islam, pemikir besar fikih, ushul, akidah, dan tasawuf penulis Ihya Ulumiddin dan Bidayatul Hidayah."),
        ("auth-qusyairi", "imam-al-qusyairi", "Imam Abdul Karim al-Qusyairi", "الإمام عبد الكريم القشيري", "Ulama tafsir dan tasawuf abad ke-5 H penyusun kitab induk Ar-Risalah al-Qusyairiyyah."),
        ("auth-ajurrum", "ibnu-ajurrum", "Syekh Ibnu Ajurrum ash-Shinhaji", "الشيخ ابن آجروم الصنهاجي", "Ahli tata bahasa Arab dari Maroko penyusun matan dasar ilmu nahwu Al-Muqaddimah al-Ajurrumiyyah."),
        ("auth-ibnu-malik", "ibnu-malik", "Imam Jamaluddin Ibnu Malik", "الإمام جمال الدين ابن مالك", "Pakar nahwu dan sharaf penyusun nazham seribu bait Alfiyah Ibnu Malik."),
        ("auth-ibnu-aqil", "ibnu-aqil", "Imam Bahauddin Ibnu Aqil", "الإمام بهاء الدين ابن عقيل", "Ulama bahasa Arab asal Kairo yang menulis syarah paling masyhur atas Alfiyah Ibnu Malik."),
        ("auth-nawawi", "imam-an-nawawi", "Imam Yahya bin Syaraf an-Nawawi", "الإمام يحيى بن شرف النووي", "Muharrir mazhab Syafii sekaligus ahli hadits penyusun Riyadhus Shalihin, Al-Arbain, dan Al-Majmu."),
        ("auth-suyuthi", "jalaluddin-as-suyuthi", "Imam Jalaluddin as-Suyuthi", "الإمام جلال الدين السيوطي", "Ulama ensiklopedis dalam tafsir, hadits, kaidah fikih, dan bahasa Arab."),
        ("auth-asqalani", "ibnu-hajar-al-asqalani", "Imam Ibnu Hajar al-Asqalani", "الإمام ابن حجر العسقلاني", "Amirul Mukminin fil Hadits penyusun Bulughul Maram dan Fathul Bari."),
        ("auth-bantani", "nawawi-al-bantani", "Syekh Nawawi al-Bantani", "الشيخ محمد نووي البنتني", "Ulama besar asal Banten yang mengajar di Makkah dan menulis Nihayatuz Zain serta puluhan karya di berbagai fan."),
    ];

    let specs = vec![
        BookSpec {
            id: "book-fathul-qarib",
            slug: "fathul-qarib",
            title_latin: "Fathul Qarib al-Mujib",
            title_arabic: "فتح القريب المجيب",
            author_id: "auth-ghazzi",
            fan_id: "fan-fiqih",
            mazhab: "syafii",
            format_type: "makna",
            has_makna: true,
            access_tier: "free",
            total_volumes: 1,
            total_pages: 71,
            edition_info: "Edisi teks digital bersumber korpus turats terbuka, disusun rapi per pasal dengan rujukan Matan Abi Syuja.",
            relation_note: "Syarah atas Matan al-Ghayah wat Taqrib (Abi Syuja)",
            cover_palette: "umber",
            read_count: 1420,
            sheets: [
                ("مقدمة الكتاب", "قَالَ الشَّيْخُ الْإِمَامُ الْعَالِمُ الْعَلَّامَةُ مُحَمَّدُ بْنُ قَاسِمٍ الشَّافِعِيُّ: الْحَمْدُ لِلَّهِ تَبَرُّكًا بِفَاتِحَةِ الْكِتَابِ، لِأَنَّهَا ابْتِدَاءُ كُلِّ أَمْرٍ ذِي بَالٍ. وَبَعْدُ؛ فَهَذَا كِتَابٌ فِي غَايَةِ الِاخْتِصَارِ وَالتَّهْذِيبِ وَضَعْتُهُ عَلَى الْكِتَابِ الْمُسَمَّى بِالتَّقْرِيبِ لِيَنْتَفِعَ بِهِ الْمُبْتَدِئُ.", "Berkata Syekh Muhammad bin Qasim asy-Syafii: Segala puji bagi Allah sebagai tabarruk dengan pembukaan Al-Kitab. Amma ba'du: ini adalah kitab syarah yang ringkas dan tersusun rapi atas Matan Taqrib agar bermanfaat bagi penuntut ilmu pemula."),
                ("كتاب الطهارة وفروض الوضوء", "كِتَابُ أَحْكَامِ الطَّهَارَةِ: وَفُرُوضُ الْوُضُوءِ سِتَّةُ أَشْيَاءَ: أَحَدُهَا النِّيَّةُ، وَالثَّانِي غَسْلُ جَمِيعِ الْوَجْهِ، وَالثَّالِثُ غَسْلُ الْيَدَيْنِ مَعَ الْمِرْفَقَيْنِ، وَالرَّابِعُ مَسْحُ بَعْضِ الرَّأْسِ، وَالْخَامِسُ غَسْلُ الرِّجْلَيْنِ مَعَ الْكَعْبَيْنِ، وَالسَّادِسُ التَّرْتِيبُ.", "Kitab Hukum Thaharah: Fardhu wudhu ada enam perkara: pertama niat, kedua membasuh seluruh wajah, ketiga membasuh kedua tangan hingga siku, keempat mengusap sebagian kepala, kelima membasuh kedua kaki hingga mata kaki, dan keenam tertib."),
                ("نواقض الوضوء", "فَصْلٌ فِي نَوَاقِضِ الْوُضُوءِ: وَالَّذِي يَنْقُضُ الْوُضُوءَ خَمْسَةُ أَشْيَاءَ: مَا خَرَجَ مِنَ السَّبِيلَيْنِ، وَالنَّوْمُ عَلَى غَيْرِ هَيْئَةِ الْمُمَكِّنِ، وَزَوَالُ الْعَقْلِ بِسُكْرٍ أَوْ مَرَضٍ، وَلَمْسُ الرَّجُلِ الْمَرْأَةَ الْأَجْنَبِيَّةَ مِنْ غَيْرِ حَائِلٍ، وَمَسُّ فَرْجِ الْآدَمِيِّ بِبَاطِنِ الْكَفِّ.", "Pasal Pembatal Wudhu: Hal yang membatalkan wudhu ada lima perkara: sesuatu yang keluar dari dua jalan, tidur tidak dengan posisi duduk tetap, hilangnya akal karena mabuk atau sakit, bersentuhan kulit laki-laki dan perempuan bukan mahram tanpa penghalang, dan menyentuh kemaluan dengan telapak tangan bagian dalam."),
            ],
        },
        BookSpec {
            id: "book-fathul-muin",
            slug: "fathul-muin",
            title_latin: "Fathul Muin",
            title_arabic: "فتح المعين بشرح قرة العين",
            author_id: "auth-malibari",
            fan_id: "fan-fiqih",
            mazhab: "syafii",
            format_type: "makna",
            has_makna: true,
            access_tier: "free",
            total_volumes: 1,
            total_pages: 156,
            edition_info: "Syarah fikih Syafii lanjutan karya Syekh Zainuddin al-Malibari atas matan Qurratul Ain.",
            relation_note: "Syarah atas Qurratul Ain bi Muhimmatid Din",
            cover_palette: "bronze",
            read_count: 1185,
            sheets: [
                ("مقدمة وفضل الفقه", "الْحَمْدُ لِلَّهِ الَّذِي هَدَانَا لِهَذَا وَمَا كُنَّا لِنَهْتَدِيَ لَوْلَا أَنْ هَدَانَا اللَّهُ. أَمَّا بَعْدُ، فَهَذَا شَرْحٌ مُفِيدٌ عَلَى قُرَّةِ الْعَيْنِ بِمُهِمَّاتِ الدِّينِ يَسْهُلُ بِهِ فَهْمُ مَسَائِلِ الصَّلَاةِ وَالْمُعَامَلَاتِ.", "Segala puji bagi Allah yang telah memberi kita hidayah. Ini adalah syarah atas Qurratul Ain yang memudahkan pemahaman masalah shalat dan muamalah."),
                ("باب الصلاة وشروطها", "بَابُ الصَّلَاةِ: تُفْتَرَضُ الصَّلَوَاتُ الْمَكْتُوبَاتُ خَمْسًا فِي الْيَوْمِ وَاللَّيْلَةِ، وَشُرُوطُ الصَّلَاةِ الطَّهَارَةُ مِنَ الْحَدَثِ وَالْخَبَثِ وَسَتْرُ الْعَوْرَةِ وَاسْتِقْبَالُ الْقِبْلَةِ وَدُخُولُ الْوَقْتِ.", "Bab Shalat: Shalat fardhu diwajibkan lima kali sehari semalam. Syarat sah shalat mencakup suci dari hadats dan najis, menutup aurat, menghadap kiblat, dan masuknya waktu."),
                ("أركان الصلاة والنية", "وَأَرْكَانُ الصَّلَاةِ ثَلَاثَةَ عَشَرَ أَوَّلُهَا النِّيَّةُ بِالْقَلْبِ مُقْتَرِنَةً بِتَكْبِيرَةِ الْإِحْرَامِ، ثُمَّ الْقِيَامُ لِلْقَادِرِ فِي الْفَرْضِ، ثُمَّ قِرَاءَةُ الْفَاتِحَةِ بِسْمِ اللَّهِ الرَّحْمَنِ الرَّحِيمِ.", "Rukun shalat ada tiga belas, dimulai dengan niat di dalam hati bersamaan dengan takbiratul ihram, berdiri bagi yang mampu pada shalat fardhu, lalu membaca surat Al-Fatihah."),
            ],
        },
        BookSpec {
            id: "book-ianatuth-thalibin",
            slug: "ianatuth-thalibin",
            title_latin: "Ianatuth Thalibin",
            title_arabic: "إعانة الطالبين على حل ألفاظ فتح المعين",
            author_id: "auth-dimyathi",
            fan_id: "fan-fiqih",
            mazhab: "syafii",
            format_type: "teks",
            has_makna: false,
            access_tier: "free",
            total_volumes: 4,
            total_pages: 1420,
            edition_info: "Hasyiyah empat jilid yang mengurai istilah dan dalil dalam Fathul Muin.",
            relation_note: "Hasyiyah atas Fathul Muin",
            cover_palette: "emerald",
            read_count: 980,
            sheets: [
                ("بيان النية في العبادات", "قَوْلُهُ النِّيَّةُ هِيَ قَصْدُ الشَّيْءِ مُقْتَرِنًا بِفِعْلِهِ، وَمَحَلُّهَا الْقَلْبُ وَلَا يُشْتَرَطُ التَّلَفُّظُ بِهَا بَلْ يُسَنُّ لِيُسَاعِدَ اللِّسَانُ الْقَلْبَ.", "Niat adalah menyengaja suatu perbuatan berbarengan dengan pelaksanaannya; tempatnya di hati dan melafalkannya disunnahkan untuk membantu kekhusyukan hati."),
                ("أحكام المسح والغسل في الوضوء", "وَيَجِبُ تَعْمِيمُ الْعُضْوِ الْمَغْسُولِ بِالْمَاءِ بِحَيْثُ يَجْرِي عَلَيْهِ، بِخِلَافِ الْمَسْحِ الَّذِي يَكْفِي فِيهِ وُصُولُ الْبَلَلِ إِلَى الرَّأْسِ.", "Dalam membasuh anggota wudhu wajib mengalirkan air hingga merata, berbeda dengan mengusap yang cukup dengan basahnya tangan mengenai kepala."),
                ("حكم الماء المتغير", "الْمَاءُ الطَّهُورُ هُوَ الَّذِي بَقِيَ عَلَى أَصْلِ خِلْقَتِهِ، وَلَا يَضُرُّ تَغَيُّرُهُ بِطُولِ الْمُكْثِ أَوْ بِمَا يَشُقُّ صَوْنُ الْمَاءِ عَنْهُ.", "Air suci menyucikan adalah air yang tetap pada sifat asalnya dan tidak bermasalah bila berubah karena lama tergenang atau bercampur sesuatu yang sulit dihindari."),
            ],
        },
        BookSpec {
            id: "book-ihya-ulumiddin",
            slug: "ihya-ulumiddin",
            title_latin: "Ihya Ulumiddin",
            title_arabic: "إحياء علوم الدين",
            author_id: "auth-ghazali",
            fan_id: "fan-tasawuf",
            mazhab: "syafii",
            format_type: "teks",
            has_makna: false,
            access_tier: "free",
            total_volumes: 4,
            total_pages: 1850,
            edition_info: "Karya monumental empat bagian tentang ibadah, adat, perbuatan membinasakan, dan penyelamat jiwa.",
            relation_note: "Karya induk Imam al-Ghazali",
            cover_palette: "slate",
            read_count: 1340,
            sheets: [
                ("كتاب العلم وفضله", "كِتَابُ الْعِلْمِ: إِنَّ الْعِلْمَ أَشْرَفُ مَا رَغِبَ فِيهِ الرَّاغِبُونَ وَأَفْضَلُ مَا طَلَبَهُ الطَّالِبُونَ، وَأَنَّ الْعُلَمَاءَ وَرَثَةُ الْأَنْبِيَاءِ يَهْدُونَ النَّاسَ إِلَى طَرِيقِ الْآخِرَةِ.", "Kitab Ilmu: Ilmu adalah hal termulia yang diidamkan dan dicari. Para ulama adalah pewaris para nabi yang membimbing manusia menuju jalan akhirat."),
                ("آداب المتعلم والمعلم", "وَأَوَّلُ وَظَائِفِ الْمُتَعَلِّمِ تَقْدِيمُ طَهَارَةِ النَّفْسِ عَنْ رَذَائِلِ الْأَخْلَاقِ، فَإِنَّ الْعِلْمَ صَلَاةُ السِّرِّ وَعِبَادَةُ الْقَلْبِ.", "Tugas pertama penuntut ilmu adalah menyucikan jiwa dari akhlak tercela, karena ilmu merupakan ibadah batin dan shalatnya hati."),
                ("كتاب التوبة وشروطها", "التَّوْبَةُ عِبَارَةٌ عَنْ مَعْنًى يَنْتَظِمُ مِنْ ثَلَاثَةِ أُمُورٍ: عِلْمٍ وَحَالٍ وَفِعْلٍ؛ فَالْعِلْمُ مَعْرِفَةُ ضَرَرِ الذُّنُوبِ، وَالْحَالُ النَّدَمُ، وَالْفِعْلُ تَرْكُ الذَّنْبِ وَالْعَزْمُ عَلَى عَدَمِ الْعَوْدِ.", "Taubat tersusun dari tiga unsur: ilmu tentang bahaya dosa, rasa penyesalan mendalam, serta tindakan meninggalkan dosa disertai tekad tidak mengulanginya."),
            ],
        },
        BookSpec {
            id: "book-risalah-qusyairiyyah",
            slug: "risalah-qusyairiyyah",
            title_latin: "Ar-Risalah al-Qusyairiyyah",
            title_arabic: "الرسالة القشيرية",
            author_id: "auth-qusyairi",
            fan_id: "fan-tasawuf",
            mazhab: "general",
            format_type: "teks",
            has_makna: false,
            access_tier: "free",
            total_volumes: 1,
            total_pages: 410,
            edition_info: "Pengantar klasik kaidah tasawuf sunni, istilah maqamat, dan biografi ulama sufi awal.",
            relation_note: "Kitab rujukan dasar tasawuf",
            cover_palette: "teal",
            read_count: 615,
            sheets: [
                ("باب الصدق والإخلاص", "الْإِخْلَاصُ إِفْرَادُ الْحَقِّ سُبْحَانَهُ فِي الطَّاعَةِ بِالْقَصْدِ، وَهُوَ أَنْ يُرِيدَ بِطَاعَتِهِ التَّقَرُّبَ إِلَى اللَّهِ دُونَ شَيْءٍ آخَرَ مِنَ التَّصَنُّعِ لِلْمَخْلُوقِينَ.", "Ikhlas adalah memurnikan tujuan ketaatan semata-mata untuk mendekatkan diri kepada Allah tanpa mengharap pujian makhluk."),
                ("باب التوكل واليقين", "التَّوَكُّلُ مَحَلُّهُ الْقَلْبُ، وَالْحَرَكَةُ بِالظَّاهِرِ لَا تُنَافِي تَوَكُّلَ الْقَلْبِ إِذَا تَحَقَّقَ الْعَبْدُ أَنَّ التَّقْدِيرَ مِنْ قِبَلِ اللَّهِ تَعَالَى.", "Tawakal bertempat di hati; ikhtiar lahiriah tidak bertentangan dengan tawakal selama hamba meyakini ketentuan berasal dari Allah."),
                ("باب الأدب وحفظ الأوقات", "الْأَدَبُ اجْتِمَاعُ خِصَالِ الْخَيْرِ، وَأَهْلُ الطَّرِيقِ يُعَظِّمُونَ الْحُرُمَاتِ وَيَحْفَظُونَ الْأَوْقَاتَ بِالذِّكْرِ وَالْخِدْمَةِ.", "Adab adalah himpunan sifat kebaikan; para penempuh jalan ruhani memuliakan batas syariat dan menjaga waktu dengan zikir dan khidmah."),
            ],
        },
        BookSpec {
            id: "book-al-ajurrumiyyah",
            slug: "al-ajurrumiyyah",
            title_latin: "Al-Ajurrumiyyah",
            title_arabic: "المقدمة الآجرومية",
            author_id: "auth-ajurrum",
            fan_id: "fan-nahwu",
            mazhab: "general",
            format_type: "makna",
            has_makna: true,
            access_tier: "free",
            total_volumes: 1,
            total_pages: 48,
            edition_info: "Matan inti ilmu nahwu pemula yang merangkum kalam, i'rab, marfuat, manshubat, dan makhfudhat.",
            relation_note: "Matan dasar ilmu nahwu",
            cover_palette: "amber",
            read_count: 1510,
            sheets: [
                ("باب الكلام وأقسامه", "الْكَلَامُ هُوَ اللَّفْظُ الْمُرَكَّبُ الْمُفِيدُ بِالْوَضْعِ. وَأَقْسَامُهُ ثَلَاثَةٌ: اسْمٌ وَفِعْلٌ وَحَرْفٌ جَاءَ لِمَعْنًى.", "Kalam adalah lafal yang tersusun, memberi faedah sempurna, dan sesuai kaidah bahasa Arab. Bagiannya ada tiga: isim, fiil, dan huruf yang bermakna."),
                ("باب الإعراب وعلاماته", "الْإِعْرَابُ هُوَ تَغْيِيرُ أَوَاخِرِ الْكَلِمِ لِاخْتِلَافِ الْعَوَامِلِ الدَّاخِلَةِ عَلَيْهَا لَفْظًا أَوْ تَقْدِيرًا. وَأَقْسَامُهُ أَرْبَعَةٌ: رَفْعٌ وَنَصْبٌ وَخَفْضٌ وَجَزْمٌ.", "I'rab adalah perubahan akhir kata karena perbedaan amil yang memasukinya, baik secara lafal maupun perkiraan. Pembagiannya ada empat: rafa, nashab, khafadh, dan jazm."),
                ("باب الفاعل ونائبه", "الْفَاعِلُ هُوَ الِاسْمُ الْمَرْفُوعُ الْمَذْكُورُ قَبْلَهُ فِعْلُهُ، وَهُوَ عَلَى قِسْمَيْنِ: ظَاهِرٌ وَمُضْمَرٌ، نَحْوُ قَوْلِكَ: قَامَ زَيْدٌ وَضَرَبْتُ.", "Fail adalah isim marfu yang disebut setelah fiilnya, terbagi menjadi isim zhahir (seperti qama Zaidun) dan isim dhamir."),
            ],
        },
        BookSpec {
            id: "book-alfiyah-ibnu-malik",
            slug: "alfiyah-ibnu-malik",
            title_latin: "Alfiyah Ibnu Malik",
            title_arabic: "ألفية ابن مالك",
            author_id: "auth-ibnu-malik",
            fan_id: "fan-nahwu",
            mazhab: "general",
            format_type: "teks",
            has_makna: false,
            access_tier: "free",
            total_volumes: 1,
            total_pages: 132,
            edition_info: "Seribu bait nazham kaidah nahwu dan sharaf lengkap karya Imam Ibnu Malik.",
            relation_note: "Matan nazham induk nahwu dan sharaf",
            cover_palette: "amber",
            read_count: 1090,
            sheets: [
                ("مقدمة الناظم والكلام", "قَالَ مُحَمَّدٌ هُوَ ابْنُ مَالِكِ * أَحْمَدُ رَبِّي اللَّهَ خَيْرَ مَالِكِ. كَلَامُنَا لَفْظٌ مُفِيدٌ كَاسْتَقِمْ * وَاسْمٌ وَفِعْلٌ ثُمَّ حَرْفٌ الْكَلِمْ.", "Berkata Muhammad Ibnu Malik: Aku memuji Tuhanku Allah sebaik-baik Penguasa. Kalam menurut kami adalah lafal yang berfaedah seperti kata istaqim."),
                ("الفاعل وأحكامه", "الْفَاعِلُ الَّذِي كَمَرْفُوعَيْ أَتَى * زَيْدٌ مُنِيرًا وَجْهُهُ نِعْمَ الْفَتَى. وَبَعْدَ فِعْلٍ فَاعِلٌ فَإِنْ ظَهَرْ * فَهُوَ وَإِلَّا فَضَمِيرٌ اسْتَتَرْ.", "Fail adalah seperti dua isim marfu pada kalimat ata Zaidun dan nimal fata; posisi fail berada sesudah fiil, baik tampak atau dhamir mustatir."),
                ("المبتدأ والخبر", "مُبْتَدَأٌ زَيْدٌ وَعَاذِرٌ خَبَرْ * إِنْ قُلْتَ زَيْدٌ عَاذِرٌ مَنِ اعْتَذَرْ. وَالْخَبَرُ الْجُزْءُ الْمُتِمُّ الْفَائِدَةْ * كَاللَّهُ بَرٌّ وَالْأَيَادِي شَاهِدَةْ.", "Zaid adalah mubtada dan adzir adalah khabar; khabar merupakan bagian yang menyempurnakan faedah kalimat."),
            ],
        },
        BookSpec {
            id: "book-syarah-ibnu-aqil",
            slug: "syarah-ibnu-aqil",
            title_latin: "Syarah Ibnu Aqil",
            title_arabic: "شرح ابن عقيل على ألفية ابن مالك",
            author_id: "auth-ibnu-aqil",
            fan_id: "fan-nahwu",
            mazhab: "general",
            format_type: "teks",
            has_makna: false,
            access_tier: "free",
            total_volumes: 2,
            total_pages: 780,
            edition_info: "Penjelasan terperinci setiap bait Alfiyah Ibnu Malik disertai syawahid syair Arab.",
            relation_note: "Syarah atas Alfiyah Ibnu Malik",
            cover_palette: "bronze",
            read_count: 890,
            sheets: [
                ("شرح حد الكلام", "مَعْنَى قَوْلِهِ كَلَامُنَا لَفْظٌ مُفِيدٌ أَنَّ الْكَلَامَ عِنْدَ النَّحْوِيِّينَ مَا اشْتَمَلَ عَلَى اللَّفْظِ وَالْإِفَادَةِ التَّامَّةِ الَّتِي يَحْسُنُ السُّكُوتُ عَلَيْهَا.", "Maksud lafal berfaedah menurut ahli nahwu adalah ungkapan yang memberi pemahaman utuh sehingga pendengar tidak menunggu kelanjutan kalimat."),
                ("تفسير إعراب الفاعل", "حُكْمُ الْفَاعِلِ الرَّفْعُ دَائِمًا، وَيَجِبُ تَأْخِيرُهُ عَنْ فِعْلِهِ، فَلَوْ تَقَدَّمَ الْاسْمُ لَصَارَ مُبْتَدَأً لَا فَاعِلًا عِنْدَ الْبَصْرِيِّينَ.", "Hukum fail selalu marfu dan wajib terletak setelah fiilnya; bila isim mendahului fiil maka berkedudukan sebagai mubtada menurut ulama Bashrah."),
                ("أقسام الخبر المفرد والجملة", "وَالْخَبَرُ يَنْقَسِمُ إِلَى مُفْرَدٍ وَجُمْلَةٍ وَشِبْهِ جُمْلَةٍ، وَلَا بُدَّ فِي الْجُمْلَةِ الْوَاقِعَةِ خَبَرًا مِنْ رَابِطٍ يَرْبِطُهَا بِالْمُبْتَدَأِ.", "Khabar terbagi menjadi mufrad, jumlah, dan syibhul jumlah; pada khabar berbentuk jumlah harus ada dhamir penghubung ke mubtada."),
            ],
        },
        BookSpec {
            id: "book-riyadhus-shalihin",
            slug: "riyadhus-shalihin",
            title_latin: "Riyadhus Shalihin",
            title_arabic: "رياض الصالحين",
            author_id: "auth-nawawi",
            fan_id: "fan-hadits",
            mazhab: "general",
            format_type: "terjemah",
            has_makna: false,
            access_tier: "free",
            total_volumes: 1,
            total_pages: 640,
            edition_info: "Himpunan hadits shahih tematik seputar akidah, ibadah, akhlak, dan adab sehari-hari.",
            relation_note: "Kitab hadits adab dan penyucian jiwa",
            cover_palette: "emerald",
            read_count: 1310,
            sheets: [
                ("باب الإخلاص وإحضار النية", "عَنْ أَمِيرِ الْمُؤْمِنِينَ عُمَرَ بْنِ الْخَطَّابِ رَضِيَ اللَّهُ عَنْهُ قَالَ: سَمِعْتُ رَسُولَ اللَّهِ صَلَّى اللَّهُ عَلَيْهِ وَسَلَّمَ يَقُولُ: إِنَّمَا الْأَعْمَالُ بِالنِّيَّاتِ، وَإِنَّمَا لِكُلِّ امْرِئٍ مَا نَوَى.", "Dari Umar bin Khaththab radhiyallahu anhu: Rasulullah bersabda, sesungguhnya setiap amal bergantung pada niatnya, dan setiap orang memperoleh sesuai apa yang ia niatkan."),
                ("باب الصبر والمثابرة", "وَمَنْ يَتَصَبَّرْ يُصَبِّرْهُ اللَّهُ، وَمَا أُعْطِيَ أَحَدٌ عَطَاءً خَيْرًا وَأَوْسَعَ مِنَ الصَّبْرِ.", "Barang siapa berusaha bersabar maka Allah akan menjadikannya sabar, dan tidak ada karunia yang lebih baik serta lebih luas daripada kesabaran."),
                ("باب الصدق", "إِنَّ الصِّدْقَ يَهْدِي إِلَى الْبِرِّ وَإِنَّ الْبِرَّ يَهْدِي إِلَى الْجَنَّةِ، وَمَا يَزَالُ الرَّجُلُ يَصْدُقُ وَيَتَحَرَّى الصِّدْقَ حَتَّى يُكْتَبَ عِنْدَ اللَّهِ صِدِّيقًا.", "Sesungguhnya kejujuran membimbing kepada kebaikan dan kebaikan mengantarkan ke surga."),
            ],
        },
        BookSpec {
            id: "book-arbain-nawawiyyah",
            slug: "al-arbain-an-nawawiyyah",
            title_latin: "Al-Arbain an-Nawawiyyah",
            title_arabic: "الأربعون النووية",
            author_id: "auth-nawawi",
            fan_id: "fan-hadits",
            mazhab: "general",
            format_type: "makna",
            has_makna: true,
            access_tier: "free",
            total_volumes: 1,
            total_pages: 52,
            edition_info: "Empat puluh dua hadits pokok yang merangkum sendi-sendi ajaran Islam.",
            relation_note: "Hadits pokok ajaran Islam",
            cover_palette: "emerald",
            read_count: 1620,
            sheets: [
                ("الحديث الأول: الأعمال بالنيات", "الْحَدِيثُ الْأَوَّلُ: إِنَّمَا الْأَعْمَالُ بِالنِّيَّاتِ، فَمَنْ كَانَتْ هِجْرَتُهُ إِلَى اللَّهِ وَرَسُولِهِ فَهِجْرَتُهُ إِلَى اللَّهِ وَرَسُولِهِ.", "Hadits Pertama: Amal perbuatan dinilai menurut niatnya; siapa berhijrah karena Allah dan Rasul-Nya maka hijrahnya bernilai di sisi Allah dan Rasul-Nya."),
                ("الحديث الثاني: الإسلام والإيمان والإحسان", "أَنْ تُؤْمِنَ بِاللَّهِ وَمَلَائِكَتِهِ وَكُتُبِهِ وَرُسُلِهِ وَالْيَوْمِ الْآخِرِ وَتُؤْمِنَ بِالْقَدَرِ خَيْرِهِ وَشَرِّهِ. وَالْإِحْسَانُ أَنْ تَعْبُدَ اللَّهَ كَأَنَّكَ تَرَاهُ.", "Iman adalah percaya kepada Allah, malaikat, kitab-kitab, rasul, hari akhir, serta takdir; ihsan adalah beribadah seolah engkau melihat-Nya."),
                ("الحديث السادس: الحلال بين والحرام بين", "إِنَّ الْحَلَالَ بَيِّنٌ وَإِنَّ الْحَرَامَ بَيِّنٌ، وَبَيْنَهُمَا أُمُورٌ مُشْتَبِهَاتٌ لَا يَعْلَمُهُنَّ كَثِيرٌ مِنَ النَّاسِ، فَمَنِ اتَّقَى الشُّبُهَاتِ فَقَدِ اسْتَبْرَأَ لِدِينِهِ وَعِرْضِهِ.", "Yang halal jelas dan yang haram jelas, di antara keduanya terdapat perkara syubhat; siapa menjaga diri dari syubhat maka ia menjaga agama dan kehormatannya."),
            ],
        },
        BookSpec {
            id: "book-tafsir-jalalain",
            slug: "tafsir-jalalain",
            title_latin: "Tafsir al-Jalalain",
            title_arabic: "تفسير الجلالين",
            author_id: "auth-suyuthi",
            fan_id: "fan-tafsir",
            mazhab: "general",
            format_type: "teks",
            has_makna: false,
            access_tier: "free",
            total_volumes: 1,
            total_pages: 620,
            edition_info: "Tafsir ringkas Al-Quran lengkap 30 juz oleh Imam Jalaluddin al-Mahalli dan Jalaluddin as-Suyuthi.",
            relation_note: "Tafsir ringkas paling populer di pesantren",
            cover_palette: "teal",
            read_count: 1470,
            sheets: [
                ("تفسير سورة الفاتحة", "بِسْمِ اللَّهِ الرَّحْمَنِ الرَّحِيمِ، الْحَمْدُ لِلَّهِ رَبِّ الْعَالَمِينَ: أَيْ مَالِكُ جَمِيعِ الْخَلْقِ مِنَ الْإِنْسِ وَالْجِنِّ وَالْمَلَائِكَةِ وَالدَّوَابِّ.", "Tafsir Al-Fatihah: Rabbil Alamin bermakna Pemilik dan Pengatur seluruh makhluk, baik manusia, jin, malaikat, maupun seluruh ciptaan."),
                ("تفسير آية الكرسي (البقرة ٢٥٥)", "اللَّهُ لَا إِلَهَ إِلَّا هُوَ الْحَيُّ الْقَيُّومُ: الْقَائِمُ بِتَدْبِيرِ خَلْقِهِ، لَا تَأْخُذُهُ سِنَةٌ وَلَا نَوْمٌ، لَهُ مَا فِي السَّمَاوَاتِ وَمَا فِي الْأَرْضِ مُلْكًا وَخَلْقًا، وَسِعَ كُرْسِيُّهُ السَّمَاوَاتِ وَالْأَرْضَ أَيْ عِلْمُهُ وَسُلْطَانُهُ.", "Tafsir Ayat Kursi: Allah Al-Hayyu Al-Qayyum adalah Yang Maha Hidup dan Maha Mengatur makhluk-Nya, tidak mengantuk dan tidak tidur, Kursi-Nya meliputi langit dan bumi yakni ilmu dan kekuasaan-Nya."),
                ("تفسير سورة الإخلاص", "قُلْ هُوَ اللَّهُ أَحَدٌ: وَاحِدٌ فِي ذَاتِهِ وَصِفَاتِهِ، اللَّهُ الصَّمَدُ: الْمَقْصُودُ فِي الْحَوَائِجِ عَلَى الدَّوَامِ، لَمْ يَلِدْ وَلَمْ يُولَدْ وَلَمْ يَكُنْ لَهُ كُفُوًا أَحَدٌ.", "Tafsir Al-Ikhlas: Allah Maha Esa pada zat dan sifat-Nya, tempat bergantung segala kebutuhan makhluk secara abadi, dan tiada satu pun yang setara dengan-Nya."),
            ],
        },
        BookSpec {
            id: "book-bulughul-maram",
            slug: "bulughul-maram",
            title_latin: "Bulughul Maram",
            title_arabic: "بلوغ المرام من أدلة الأحكام",
            author_id: "auth-asqalani",
            fan_id: "fan-hadits",
            mazhab: "general",
            format_type: "teks",
            has_makna: false,
            access_tier: "free",
            total_volumes: 1,
            total_pages: 480,
            edition_info: "Kumpulan hadits-hadits hukum disertai penjelasan derajat dan perawi oleh Ibnu Hajar al-Asqalani.",
            relation_note: "Kitab dalil hadits hukum fikih",
            cover_palette: "olive",
            read_count: 960,
            sheets: [
                ("باب المياه في الطهارة", "عَنْ أَبِي هُرَيْرَةَ رَضِيَ اللَّهُ عَنْهُ قَالَ: قَالَ رَسُولُ اللَّهِ صَلَّى اللَّهُ عَلَيْهِ وَسَلَّمَ فِي الْبَحْرِ: هُوَ الطَّهُورُ مَاؤُهُ، الْحِلُّ مَيْتَتُهُ.", "Tentang air laut, Rasulullah bersabda: Airnya suci lagi menyucikan dan bangkai hewannya halal."),
                ("باب الوضوء وصفة غسل النبي", "تَوَضَّأَ النَّبِيُّ صَلَّى اللَّهُ عَلَيْهِ وَسَلَّمَ فَغَسَلَ كَفَّيْهِ ثَلَاثًا ثُمَّ تَمَضْمَضَ وَاسْتَنْشَقَ وَغَسَلَ وَجْهَهُ وَيَدَيْهِ إِلَى الْمِرْفَقَيْنِ وَمَسَحَ بِرَأْسِهِ وَغَسَلَ رِجْلَيْهِ إِلَى الْكَعْبَيْنِ.", "Nabi berwudhu dengan membasuh kedua telapak tangan tiga kali, berkumur, istinsyaq, membasuh wajah dan kedua tangan hingga siku, mengusap kepala, dan membasuh kaki hingga mata kaki."),
                ("باب الأذان ومواقيت الصلاة", "وَقْتُ الظُّهْرِ إِذَا زَالَتِ الشَّمْسُ وَكَانَ ظِلُّ الرَّجُلِ كَطُولِهِ مَا لَمْ يَحْضُرِ الْعَصْرُ.", "Waktu shalat Zhuhur dimulai saat matahari tergelincir hingga bayangan benda sama panjangnya sebelum masuk waktu Ashar."),
            ],
        },
        BookSpec {
            id: "book-al-iqna",
            slug: "al-iqna-abi-syuja",
            title_latin: "Al-Iqna fi Hall Alfazh Abi Syuja",
            title_arabic: "الإقناع في حل ألفاظ أبي شجاع",
            author_id: "auth-ghazzi",
            fan_id: "fan-fiqih",
            mazhab: "syafii",
            format_type: "teks",
            has_makna: false,
            access_tier: "free",
            total_volumes: 2,
            total_pages: 690,
            edition_info: "Syarah luas atas Matan Abi Syuja yang sering menjadi rujukan lanjutan setelah Fathul Qarib.",
            relation_note: "Syarah luas atas Matan Abi Syuja",
            cover_palette: "navy",
            read_count: 540,
            sheets: [
                ("تفصيل شروط صحة الوضوء", "شُرُوطُ الْوُضُوءِ عَشَرَةٌ: الْإِسْلَامُ وَالتَّمْيِيزُ وَالنَّقَاءُ عَنِ الْحَيْضِ وَالنِّفَاسِ وَعَمَّا يَمْنَعُ وُصُولَ الْمَاءِ إِلَى الْبَشَرَةِ وَعِلْمُ الْكَيْفِيَّةِ.", "Syarat sah wudhu mencakup Islam, tamyiz, suci dari haid dan nifas, tidak ada penghalang air pada kulit, serta mengetahui tata caranya."),
                ("أحكام المسح على الخفين", "وَالْمَسْحُ عَلَى الْخُفَّيْنِ جَائِزٌ فِي الْحَضَرِ يَوْمًا وَلَيْلَةً وَلِلْمُسَافِرِ ثَلَاثَةَ أَيَّامٍ بِلَيَالِيهِنَّ إِذَا لُبِسَا عَلَى طَهَارَةٍ كَامِلَةٍ.", "Mengusap khuf diperbolehkan satu hari satu malam bagi mukim dan tiga hari tiga malam bagi musafir jika dipakai dalam keadaan suci sempurna."),
                ("فصل في شروط إمام الجماعة", "وَيُشْتَرَطُ لِصِحَّةِ الْقُدْوَةِ عِلْمُ الْمَأْمُومِ بِانْتِقَالَاتِ الْإِمَامِ وَاجْتِمَاعُهُمَا فِي مَكَانٍ وَاحِدٍ وَمُتَابَعَتُهُ فِي الْأَفْعَالِ.", "Sahnya bermakmum mensyaratkan makmum mengetahui perpindahan gerakan imam, berada pada satu tempat yang tersambung, dan mengikuti gerakan imam."),
            ],
        },
        BookSpec {
            id: "book-bidayatul-hidayah",
            slug: "bidayatul-hidayah",
            title_latin: "Bidayatul Hidayah",
            title_arabic: "بداية الهداية",
            author_id: "auth-ghazali",
            fan_id: "fan-akhlak",
            mazhab: "general",
            format_type: "makna",
            has_makna: true,
            access_tier: "free",
            total_volumes: 1,
            total_pages: 96,
            edition_info: "Panduan praktis adab ketaatan harian, menjauhi maksiat batin, dan adab pergaulan.",
            relation_note: "Mukadimah praktis menuju Ihya Ulumiddin",
            cover_palette: "umber",
            read_count: 1120,
            sheets: [
                ("آداب الاستيقاظ والدخول في الطاعة", "إِذَا اسْتَيْقَظْتَ مِنَ النَّوْمِ فَاجْتَهِدْ أَنْ تَسْتَيْقِظَ قَبْلَ طُلُوعِ الْفَجْرِ وَلْيَكُنْ أَوَّلُ مَا يَجْرِي عَلَى قَلْبِكَ وَلِسَانِكَ ذِكْرُ اللَّهِ تَعَالَى.", "Apabila engkau bangun tidur, berusahalah bangun sebelum fajar dan jadikanlah zikir kepada Allah sebagai hal pertama di hati dan lisanmu."),
                ("آداب دخول المسجد", "وَلْيَكُنْ مَشْيُكَ إِلَى الْمَسْجِدِ بِسَكِينَةٍ وَوَقَارٍ وَقَدِّمْ رِجْلَكَ الْيُمْنَى عِنْدَ الدُّخُولِ.", "Berjalanlah menuju masjid dengan tenang dan berwibawa, serta dahulukan kaki kanan ketika masuk."),
                ("اجتناب معاصي القلب", "فَاحْفَظْ قَلْبَكَ مِنَ الْحَسَدِ وَالرِّيَاءِ وَالْعُجْبِ وَالْكِبْرِ، فَإِنَّهَا الْمُهْلِكَاتُ الَّتِي تَفْسِدُ الْأَعْمَالَ الصَّالِحَةَ.", "Jagalah hatimu dari sifat hasad, riya, ujub, dan sombong karena sifat-sifat itulah yang merusak amal kebaikan."),
            ],
        },
        BookSpec {
            id: "book-nihayatuz-zain",
            slug: "nihayatuz-zain",
            title_latin: "Nihayatuz Zain",
            title_arabic: "نهاية الزين في إرشاد المبتدئين",
            author_id: "auth-bantani",
            fan_id: "fan-fiqih",
            mazhab: "syafii",
            format_type: "teks",
            has_makna: false,
            access_tier: "free",
            total_volumes: 1,
            total_pages: 412,
            edition_info: "Syarah fikih Syafii oleh ulama Nusantara Syekh Nawawi al-Bantani atas Qurratul Ain.",
            relation_note: "Syarah atas Qurratul Ain karya al-Malibari",
            cover_palette: "navy",
            read_count: 870,
            sheets: [
                ("مقدمة الشيخ نووي البنتني", "قَالَ الْعَبْدُ الْفَقِيرُ مُحَمَّدُ نَوَوِي الْبَنْتَنِي: هَذَا شَرْحٌ عَلَى قُرَّةِ الْعَيْنِ جَمَعْتُ فِيهِ مَا يَحْتَاجُ إِلَيْهِ الْمُبْتَدِئُ فِي الْفِقْهِ الشَّافِعِيِّ.", "Syekh Nawawi al-Bantani berkata: Ini adalah syarah atas Qurratul Ain yang menghimpun pembahasan penting bagi pelajar fikih Syafii."),
                ("باب الزكاة ومصارفها", "تَجِبُ الزَّكَاةُ فِي النَّعَمِ وَالنَّقْدَيْنِ وَالْمُعَشَّرَاتِ وَعُرُوضِ التِّجَارَةِ إِذَا بَلَغَتْ النِّصَابَ وَحَالَ الْحَوْلُ.", "Zakat wajib dikeluarkan pada hewan ternak, emas-perak, hasil pertanian tertentu, dan barang dagangan bila mencapai nisab dan haul."),
                ("باب الصيام وأركانه", "أَرْكَانُ الصَّوْمِ ثَلَاثَةٌ: صَائِمٌ، وَنِيَّةٌ مُبَيَّتَةٌ لِكُلِّ يَوْمٍ فِي الْفَرْضِ، وَالْإِمْسَاكُ عَنِ الْمُفْطِرَاتِ مِنَ الْفَجْرِ إِلَى الْغُرُوبِ.", "Rukun puasa ada tiga: orang yang berpuasa, niat pada malam hari untuk puasa wajib, dan menahan diri dari pembatal sejak terbit fajar hingga terbenam matahari."),
            ],
        },
        BookSpec {
            id: "book-asybah-nazhair",
            slug: "al-asybah-wan-nazhair",
            title_latin: "Al-Asybah wan Nazhair",
            title_arabic: "الأشباه والنظائر في قواعد وفروع فقه الشافعية",
            author_id: "auth-suyuthi",
            fan_id: "fan-ushul",
            mazhab: "syafii",
            format_type: "teks",
            has_makna: false,
            access_tier: "free",
            total_volumes: 1,
            total_pages: 560,
            edition_info: "Kaidah-kaidah induk fikih Syafii beserta cabang masalah yang serupa.",
            relation_note: "Kitab qawaid fiqhiyyah induk",
            cover_palette: "navy",
            read_count: 680,
            sheets: [
                ("القاعدة الأولى: الأمور بمقاصدها", "الْقَاعِدَةُ الْأُولَى: الْأُمُورُ بِمَقَاصِدِهَا؛ وَالْأَصْلُ فِيهَا حَدِيثُ إِنَّمَا الْأَعْمَالُ بِالنِّيَّاتِ، وَيَتَفَرَّعُ عَلَيْهَا أَبْوَابُ الْوُضُوءِ وَالصَّلَاةِ وَالْعُقُودِ.", "Kaidah Pertama: Segala urusan bergantung pada tujuannya; berlandaskan hadits niat dan melahirkan cabang hukum dalam wudhu, shalat, hingga akad muamalah."),
                ("القاعدة الثانية: اليقين لا يزول بالشك", "الْقَاعِدَةُ الثَّانِيَةُ: الْيَقِينُ لَا يَزُولُ بِالشَّكِّ؛ فَمَنْ تَيَقَّنَ الطَّهَارَةَ وَشَكَّ فِي الْحَدَثِ فَهُوَ مُتَطَهِّرٌ.", "Kaidah Kedua: Keyakinan tidak gugur oleh keraguan; siapa yakin sudah berwudhu lalu ragu apakah batal, ia tetap dihukumi suci."),
                ("القاعدة الثالثة: المشقة تجلب التيسير", "الْقَاعِدَةُ الثَّالِثَةُ: الْمَشَقَّةُ تَجْلِبُ التَّيْسِيرَ؛ كَالْجَمْعِ وَالْقَصْرِ فِي السَّفَرِ وَالتَّيَمُّمِ عِنْدَ فَقْدِ الْمَاءِ.", "Kaidah Ketiga: Kesulitan mendatangkan kemudahan, seperti rukhshah jamak-qashar dalam safar dan tayamum saat ketiadaan air."),
            ],
        },
        BookSpec {
            id: "book-hawi-lil-fatawi",
            slug: "al-hawi-lil-fatawi",
            title_latin: "Al-Hawi lil Fatawi",
            title_arabic: "الحاوي للفتاوي",
            author_id: "auth-suyuthi",
            fan_id: "fan-fiqih",
            mazhab: "syafii",
            format_type: "teks",
            has_makna: false,
            access_tier: "free",
            total_volumes: 2,
            total_pages: 840,
            edition_info: "Himpunan fatwa fikih, hadits, dan tafsir Imam Jalaluddin as-Suyuthi.",
            relation_note: "Kumpulan fatwa tematik",
            cover_palette: "emerald",
            read_count: 510,
            sheets: [
                ("مسألة في آداب المساجد والوقف", "وَمَا وُقِفَ عَلَى مَسْجِدٍ يُصْرَفُ فِي عِمَارَتِهِ وَمَصَالِحِهِ بِحَسَبِ شَرْطِ الْوَاقِفِ مَا لَمْ يُخَالِفِ الشَّرْعَ.", "Harta wakaf untuk masjid dibelanjakan guna pemakmuran dan kemaslahatannya sesuai syarat wakif selama selaras dengan syariat."),
                ("فصل في قراءة القرآن جماعة", "الِاجْتِمَاعُ عَلَى تِلَاوَةِ الْقُرْآنِ وَالذِّكْرِ فِي الْمَسَاجِدِ مُسْتَحَبٌّ إِذَا لَمْ يَحْصُلْ تَشْوِيشٌ عَلَى الْمُصَلِّينَ.", "Berkumpul membaca Al-Quran dan berzikir di masjid adalah dianjurkan selama tidak mengganggu orang yang sedang shalat."),
                ("جواب في حكم التجديد في الفروع", "الْمُعْتَبَرُ فِي الْفَتْوَى الرُّجُوعُ إِلَى كُتُبِ الْمَذْهَبِ الْمُعْتَمَدَةِ وَنُصُوصِ الْأَئِمَّةِ الْمُحَقِّقِينَ.", "Rujukan utama dalam berfatwa adalah kitab-kitab muktabar dalam mazhab dan nash para imam ahli tahqiq."),
            ],
        },
        BookSpec {
            id: "book-al-majmu",
            slug: "al-majmu-syarh-muhadzdzab",
            title_latin: "Al-Majmu Syarh al-Muhadzdzab",
            title_arabic: "المجموع شرح المهذب",
            author_id: "auth-nawawi",
            fan_id: "fan-fiqih",
            mazhab: "syafii",
            format_type: "teks",
            has_makna: false,
            access_tier: "free",
            total_volumes: 9,
            total_pages: 4200,
            edition_info: "Ensiklopedia fikih perbandingan mazhab paling otoritatif dalam tradisi Syafii.",
            relation_note: "Syarah atas al-Muhadzdzab (asy-Syirazi)",
            cover_palette: "navy",
            read_count: 745,
            sheets: [
                ("مقدمة في آداب العالم والمتعلم", "يَنْبَغِي لِلطَّالِبِ أَنْ يَتَحَلَّى بِالتَّوَاضُعِ وَحُسْنِ الْخُلُقِ وَأَنْ يُقَارِنَ بَيْنَ نُصُوصِ الْأَئِمَّةِ لِيَعْرِفَ مَأْخَذَ الْأَحْكَامِ.", "Pelajar hendaknya menghiasi diri dengan kerendahan hati dan akhlak mulia serta membandingkan dalil para imam untuk memahami sumber hukum."),
                ("مسألة نواقض الوضوء عند الأئمة", "لَمْسُ الْمَرْأَةِ الْأَجْنَبِيَّةِ يَنْقُضُ الْوُضُوءَ عِنْدَ الشَّافِعِيِّ، وَفِي الْمَذَاهِبِ الْأُخْرَى تَفْصِيلٌ بِالشَّهْوَةِ أَوْ عَدَمِهَا.", "Menyentuh kulit perempuan non-mahram membatalkan wudhu dalam mazhab Syafii, sedangkan mazhab lain merincinya berdasarkan ada tidaknya syahwat."),
                ("حكم صلاة الجماعة في الحضر", "صَلَاةُ الْجَمَاعَةِ فَرْضُ كِفَايَةٍ عِنْدَ الشَّافِعِيَّةِ فِي الصَّلَوَاتِ الْخَمْسِ الْمَكْتُوبَاتِ بِشَرْطِ إِظْهَارِ الشَّعَائِرِ.", "Shalat berjamaah hukumnya fardhu kifayah menurut mazhab Syafii pada shalat wajib lima waktu agar syiar Islam tampak nyata."),
            ],
        },
    ];

    let mut books = Vec::with_capacity(specs.len());
    let mut pages = Vec::with_capacity(specs.len() * 3);

    for spec in &specs {
        let author = raw_authors
            .iter()
            .find(|a| a.0 == spec.author_id)
            .expect("valid seed author");
        let fan = raw_fans
            .iter()
            .find(|f| f.0 == spec.fan_id)
            .expect("valid seed fan");

        books.push(Book {
            id: spec.id.to_string(),
            slug: spec.slug.to_string(),
            title_latin: spec.title_latin.to_string(),
            title_arabic: spec.title_arabic.to_string(),
            author_id: author.0.to_string(),
            author_slug: author.1.to_string(),
            author_name: author.2.to_string(),
            fan_id: fan.0.to_string(),
            fan_slug: fan.1.to_string(),
            fan_name: fan.2.to_string(),
            mazhab: spec.mazhab.to_string(),
            format_type: spec.format_type.to_string(),
            has_digital_text: true,
            has_makna: spec.has_makna,
            access_tier: spec.access_tier.to_string(),
            total_volumes: spec.total_volumes,
            total_pages: spec.total_pages,
            total_digital_sheets: spec.sheets.len() as i32,
            edition_info: spec.edition_info.to_string(),
            relation_note: spec.relation_note.to_string(),
            source_info: "Korpus Turats Terbuka (OpenITI / Edisi Klasik Domain Publik)".to_string(),
            license_note: "Domain publik; bebas diakses, dipelajari, dan disalin rujukannya.".to_string(),
            file_size_bytes: if spec.has_makna { 42_500_000 } else { 4_800_000 },
            cover_palette: spec.cover_palette.to_string(),
            read_count: spec.read_count,
            is_featured: spec.access_tier == "free",
        });

        for (idx, (chapter, vocalized, translation)) in spec.sheets.iter().enumerate() {
            let sheet_num = (idx + 1) as i32;
            let raw_unvocalized = strip_only_harakat(vocalized);
            let normalized = normalize_arabic(vocalized);
            pages.push(BookPage {
                id: format!("{}-sheet-{}", spec.id, sheet_num),
                book_id: spec.id.to_string(),
                volume_number: 1,
                page_number: sheet_num,
                sheet_number: sheet_num,
                chapter_title: (*chapter).to_string(),
                content_arabic_raw: raw_unvocalized,
                content_arabic_normalized: normalized,
                has_harakat: false,
                content_with_harakat_cached: (*vocalized).to_string(),
                translation_id_cached: (*translation).to_string(),
            });
        }
    }

    let fans = raw_fans
        .iter()
        .map(|(id, slug, name, sort_order, color)| {
            let count = books.iter().filter(|b| b.fan_id == *id).count();
            Fan {
                id: (*id).to_string(),
                slug: (*slug).to_string(),
                name: (*name).to_string(),
                sort_order: *sort_order,
                color_token: (*color).to_string(),
                book_count: count,
            }
        })
        .collect();

    let authors = raw_authors
        .iter()
        .map(|(id, slug, name_latin, name_arabic, bio)| {
            let author_books: Vec<&Book> = books.iter().filter(|b| b.author_id == *id).collect();
            let mut distinct_fans: Vec<&str> = author_books.iter().map(|b| b.fan_id.as_str()).collect();
            distinct_fans.sort_unstable();
            distinct_fans.dedup();
            Author {
                id: (*id).to_string(),
                slug: (*slug).to_string(),
                name_latin: (*name_latin).to_string(),
                name_arabic: (*name_arabic).to_string(),
                bio: (*bio).to_string(),
                book_count: author_books.len(),
                fan_count: distinct_fans.len(),
            }
        })
        .collect();

    SeedCatalog {
        fans,
        authors,
        books,
        pages,
    }
}

fn strip_only_harakat(input: &str) -> String {
    input
        .chars()
        .filter(|ch| !matches!(ch, '\u{064B}'..='\u{065F}' | '\u{0670}'))
        .collect()
}

pub fn build_seed_faqs() -> Vec<FaqCategory> {
    vec![
        FaqCategory {
            id: "unduh-pasang".to_string(),
            title: "Unduh dan pasang".to_string(),
            items: vec![
                FaqItem {
                    id: "faq-pwa".to_string(),
                    question: "Bagaimana cara memasang di HP Android atau iPhone?".to_string(),
                    answer: "Buka aplikasi lewat Chrome (Android) atau Safari (iPhone), lalu pilih Tambahkan ke Layar Utama untuk akses cepat seperti aplikasi terpasang.".to_string(),
                },
                FaqItem {
                    id: "faq-gratis-pro".to_string(),
                    question: "Apa perbedaan akun Gratis dan Pro AI?".to_string(),
                    answer: "Seluruh kitab, pencarian ibarat Arab, daftar isi, Stabilo lima warna, koleksi, dan unduhan PDF 100% gratis tanpa iklan. Paket Pro AI (Rp29.000/bulan atau Rp249.000/tahun) khusus untuk membuka fitur kecerdasan buatan: Tanya AI, Terjemah AI, Beri Harakat AI, dan Pemetaan Pasal AI.".to_string(),
                },
            ],
        },
        FaqCategory {
            id: "tanya-ai".to_string(),
            title: "Tanya AI dan Pencarian Ibarat".to_string(),
            items: vec![
                FaqItem {
                    id: "faq-scope".to_string(),
                    question: "Bagaimana cara membatasi Tanya AI ke satu kitab saja?".to_string(),
                    answer: "Cukup sebutkan nama kitab di dalam pertanyaan Anda, misalnya: jelaskan syarat wudhu di Fathul Qarib. Pencarian rujukan otomatis difokuskan ke kitab tersebut.".to_string(),
                },
                FaqItem {
                    id: "faq-ibarat".to_string(),
                    question: "Apakah pencarian Ibarat memotong kuota Tanya AI?".to_string(),
                    answer: "Tidak. Pencarian Ibarat langsung menelusuri indeks teks Arab di server tanpa mengurangi jatah Tanya AI harian Anda.".to_string(),
                },
            ],
        },
        FaqCategory {
            id: "reader-stabilo".to_string(),
            title: "Membaca dan Stabilo".to_string(),
            items: vec![
                FaqItem {
                    id: "faq-harakat".to_string(),
                    question: "Bagaimana cara menampilkan harakat pada kitab teks polos?".to_string(),
                    answer: "Aktifkan pilihan Dengan harakat pada menu Tampilan Baca di halaman Profil, atau tekan tombol Beri harakat di bawah lembaran kitab yang sedang dibuka.".to_string(),
                },
                FaqItem {
                    id: "faq-stabilo".to_string(),
                    question: "Apakah sorotan Stabilo tersimpan otomatis?".to_string(),
                    answer: "Ya. Semua sorotan 5 warna di pembaca teks maupun PDF Makna tersimpan ke akun Anda dan dapat dihapus kapan saja melalui mode Hapus atau tombol Urung.".to_string(),
                },
            ],
        },
    ]
}
