export type SeedListingConfig =
  | {
      kind: "sale-eth";
      priceEth: string;
      durationDays: number;
    }
  | {
      kind: "sale-vusdc";
      priceVusdc: string;
      durationDays: number;
    }
  | {
      kind: "rent";
      dailyPriceEth: string;
      depositEth: string;
      maxRentDays: number;
    }
  | {
      kind: "auction";
      startPriceEth: string;
      durationDays: number;
    };

export interface SeedAttestationConfig {
  /** 0 = Ownership, 1 = Authenticity, 2 = Inspection, 3 = Maintenance */
  attType: 0 | 1 | 2 | 3;
  /** Which registered verifier issues it: 0 = deployer, 1 = verifier1 (cat 0,1), 2 = verifier2 (cat 2,3) */
  verifierIndex?: 0 | 1 | 2;
  /** If true, uses ZeroHash (for Maintenance logs) instead of asset's docHash */
  useZeroHash?: boolean;
  summary: string;
}

export interface SeedAssetDefinition {
  id: number;
  /** 0=RealEstate, 1=Vehicle, 2=Electronics, 3=Luxury, 4=Digital, 5=Other */
  category: 0 | 1 | 2 | 3 | 4 | 5;
  docSecret: string;
  royaltyBps: number;
  metadata: {
    name: string;
    description: string;
    image: string;
    location: string;
    attributes: Record<string, string>;
  };
  attestations: SeedAttestationConfig[];
  listing: SeedListingConfig;
}

export const SEED_ASSETS: SeedAssetDefinition[] = [
  // ======================== ORIGINAL 4 DEMO ASSETS (PRESERVED) ========================
  {
    id: 1,
    category: 0,
    docSecret: "SO_HONG_C12_LUMIERE_RIVERSIDE_2026",
    royaltyBps: 250,
    metadata: {
      name: "Căn hộ Lumiere Riverside #12A",
      description:
        "Căn hộ 2 phòng ngủ view sông Sài Gòn, đầy đủ nội thất chuẩn khách sạn. Hỗ trợ thuê qua ERC-4907 và kiểm tra bàn giao trước khi hoàn cọc.",
      image: "/demo/assets/asset-01.jpg",
      location: "TP. Thủ Đức, TP. Hồ Chí Minh",
      attributes: {
        "Diện tích": "78 m²",
        "Số phòng ngủ": "2 phòng",
        "Pháp lý": "Sổ hồng riêng",
        Tầng: "12A - Tháp Đông",
      },
    },
    attestations: [
      {
        attType: 0,
        verifierIndex: 0,
        summary: "Đã đối chiếu sổ hồng điện tử và quyền sở hữu hợp pháp của chủ nhà.",
      },
    ],
    listing: { kind: "rent", dailyPriceEth: "0.05", depositEth: "0.2", maxRentDays: 30 },
  },
  {
    id: 2,
    category: 1,
    docSecret: "DANG_KIEM_VF8_PLUS_51K88899",
    royaltyBps: 300,
    metadata: {
      name: "VinFast VF 8 Plus AWD (2024)",
      description:
        "Xe điện 2 cầu bản Plus màu Xanh VinFast, pin sở hữu, lịch sử bảo dưỡng chính hãng minh bạch onchain chống tua công-tơ-mét.",
      image: "/demo/assets/asset-02.jpg",
      location: "Quận Cầu Giấy, Hà Nội",
      attributes: {
        "Số ODO": "12.400 km",
        "Năm sản xuất": "2024",
        "Biển số / Số khung": "51K-888.99 / RLNVF8...",
        "Tình trạng pin": "98% SOH (Mua đứt pin)",
      },
    },
    attestations: [
      {
        attType: 2,
        verifierIndex: 0,
        summary: "Kiểm định ODO 12.400 km chuẩn xác, không thủy kích, không đâm đụng.",
      },
      {
        attType: 3,
        verifierIndex: 0,
        useZeroHash: true,
        summary: "Bảo dưỡng định kỳ mốc 10.000 km tại xưởng dịch vụ chính hãng.",
      },
    ],
    listing: { kind: "sale-eth", priceEth: "1.5", durationDays: 7 },
  },
  {
    id: 3,
    category: 3,
    docSecret: "OMEGA_SPEEDMASTER_SN_88421099",
    royaltyBps: 500,
    metadata: {
      name: "Omega Speedmaster Moonwatch Professional",
      description:
        "Phiên bản kính Hesalite Calibre 3861 fullbox sổ thẻ 2024. Đấu giá công khai trên chuỗi với bước giá 5% và chống snipe phút chót.",
      image: "/demo/assets/asset-03.jpg",
      location: "Quận 1, TP. Hồ Chí Minh",
      attributes: {
        "Thương hiệu": "Omega",
        "Mã tham chiếu": "310.30.42.50.01.001",
        Serial: "88421099",
        "Phụ kiện": "Fullbox, thẻ bảo hành 2024",
      },
    },
    attestations: [
      {
        attType: 1,
        verifierIndex: 0,
        summary: "Giám định bộ máy Calibre 3861 và số serial trùng thẻ bảo hành chính hãng.",
      },
    ],
    listing: { kind: "auction", startPriceEth: "0.8", durationDays: 3 },
  },
  {
    id: 4,
    category: 2,
    docSecret: "MACBOOK_PRO_M3_MAX_C02ZN1234",
    royaltyBps: 200,
    metadata: {
      name: "MacBook Pro 16 M3 Max 64GB / 2TB",
      description:
        "Máy trạm cấu hình cao thanh toán bằng Stablecoin VUSDC qua Smart Escrow, đang chờ tổ chức thẩm định xác thực Serial.",
      image: "/demo/assets/asset-04.jpg",
      location: "Quận Hải Châu, Đà Nẵng",
      attributes: {
        Serial: "C02ZN1234MD6",
        "Cấu hình": "M3 Max 16-core / 64GB RAM / 2TB SSD",
        "Bảo hành": "AppleCare+ đến 08/2027",
        "Chu kỳ sạc": "24 lần",
      },
    },
    attestations: [],
    listing: { kind: "sale-vusdc", priceVusdc: "2500", durationDays: 5 },
  },

  // ======================== REAL ESTATE (CATEGORY 0) — 8 NEW ========================
  {
    id: 5,
    category: 0,
    docSecret: "SO_HONG_BIET_THU_THAO_DIEN_380M2_2025",
    royaltyBps: 200,
    metadata: {
      name: "Biệt thự Thảo Điền Compound 380m²",
      description:
        "Biệt thự đơn lập khu compound an ninh 24/7, hồ bơi riêng sân vườn nhiệt đới, nội thất nhập khẩu Ý, pháp lý sổ hồng hoàn công đầy đủ.",
      image: "/demo/assets/asset-05.jpg",
      location: "Phường Thảo Điền, TP. Thủ Đức, TP.HCM",
      attributes: {
        "Diện tích": "380 m² (3 tầng)",
        "Số phòng": "5 phòng ngủ, 6 WC",
        "Pháp lý": "Sổ hồng hoàn công 2024",
        "Tiện ích": "Hồ bơi riêng & Garage 2 ô tô",
      },
    },
    attestations: [
      {
        attType: 0,
        verifierIndex: 1,
        summary: "Xác nhận quyền sử dụng đất và tài sản gắn liền không tranh chấp, không thế chấp.",
      },
    ],
    listing: { kind: "sale-eth", priceEth: "28", durationDays: 14 },
  },
  {
    id: 6,
    category: 0,
    docSecret: "SO_HONG_PENTHOUSE_EMPIRE_CITY_245M2",
    royaltyBps: 250,
    metadata: {
      name: "Penthouse Empire City Thủ Thiêm 245m²",
      description:
        "Căn hộ thông tầng view trực diện Bitexco và sông Sài Gòn, thang máy riêng, bàn giao full nội thất cao cấp thiết kế riêng.",
      image: "/demo/assets/asset-06.jpg",
      location: "Khu đô thị Thủ Thiêm, TP. Thủ Đức",
      attributes: {
        "Diện tích": "245 m² (Duplex)",
        "Số phòng": "4 phòng ngủ + Sky Garden",
        "Pháp lý": "Hợp đồng mua bán / Đang cấp sổ",
        Hướng: "Tây Nam - View Quận 1",
      },
    },
    attestations: [
      {
        attType: 0,
        verifierIndex: 1,
        summary: "Đã đối chiếu hồ sơ chủ đầu tư và xác nhận tình trạng pháp lý hợp lệ.",
      },
    ],
    listing: { kind: "sale-eth", priceEth: "18.5", durationDays: 14 },
  },
  {
    id: 7,
    category: 0,
    docSecret: "SO_DO_RESORT_VILLA_BAI_KHEM_PQ_2025",
    royaltyBps: 200,
    metadata: {
      name: "Biệt thự nghỉ dưỡng Phú Quốc Bãi Khem",
      description:
        "Villa mặt biển 3 phòng ngủ có hồ bơi vô cực riêng, quản lý vận hành chuẩn 5 sao. Cho thuê ngắn/dài hạn minh bạch hợp đồng ERC-4907.",
      image: "/demo/assets/asset-07.jpg",
      location: "Bãi Khem, TP. Phú Quốc, Kiên Giang",
      attributes: {
        "Diện tích": "260 m²",
        "Số phòng": "3 phòng ngủ hướng biển",
        "Pháp lý": "Sổ hồng sở hữu lâu dài",
        "Hồ bơi": "Vô cực riêng 45 m²",
      },
    },
    attestations: [
      {
        attType: 0,
        verifierIndex: 1,
        summary: "Xác thực giấy chứng nhận quyền sở hữu biệt thự nghỉ dưỡng hợp lệ.",
      },
      {
        attType: 2,
        verifierIndex: 0,
        summary: "Kiểm định chất lượng nội thất và hệ thống kỹ thuật đạt chuẩn bàn giao 5 sao.",
      },
    ],
    listing: { kind: "rent", dailyPriceEth: "0.12", depositEth: "0.5", maxRentDays: 30 },
  },
  {
    id: 8,
    category: 0,
    docSecret: "SO_HONG_SHOPHOUSE_OCP2_DL_SAN_HO",
    royaltyBps: 200,
    metadata: {
      name: "Shophouse Vinhomes Ocean Park 2 Mặt Đại Lộ",
      description:
        "Căn shophouse 5 tầng mặt tiền đại lộ San Hô rộng 51m, vị trí kinh doanh sầm uất, thanh toán linh hoạt bằng Stablecoin VUSDC qua Smart Escrow.",
      image: "/demo/assets/asset-08.jpg",
      location: "Văn Giang, Hưng Yên (Phía Đông Hà Nội)",
      attributes: {
        "Diện tích": "112 m² (DTXD 460 m²)",
        "Số tầng": "5 tầng + Tum",
        "Pháp lý": "Sổ đỏ lâu dài",
        "Mặt tiền": "7m - Đại lộ 51m",
      },
    },
    attestations: [
      {
        attType: 0,
        verifierIndex: 1,
        summary: "Đối chiếu sổ đỏ gốc tại Văn phòng Đăng ký Đất đai, thông tin trùng khớp 100%.",
      },
    ],
    listing: { kind: "sale-vusdc", priceVusdc: "420000", durationDays: 14 },
  },
  {
    id: 9,
    category: 0,
    docSecret: "HD_THUE_OFFICE_DEUTSCHES_HAUS_Q1",
    royaltyBps: 150,
    metadata: {
      name: "Văn phòng Hạng A Deutsches Haus Quận 1",
      description:
        "Sàn văn phòng chuẩn LEED Platinum tại đường Lê Duẩn, đầy đủ bàn ghế và phòng họp thông minh. Hỗ trợ thuê quyền sử dụng theo ngày/tháng.",
      image: "/demo/assets/asset-09.jpg",
      location: "33 Lê Duẩn, Quận 1, TP. Hồ Chí Minh",
      attributes: {
        "Diện tích": "160 m²",
        "Sức chứa": "25–35 nhân sự",
        "Pháp lý": "Hợp đồng ủy quyền cho thuê lại",
        "Chứng nhận": "LEED Platinum",
      },
    },
    attestations: [
      {
        attType: 0,
        verifierIndex: 1,
        summary: "Xác nhận quyền khai thác và cho thuê lại hợp pháp từ Ban Quản lý tòa nhà.",
      },
    ],
    listing: { kind: "rent", dailyPriceEth: "0.08", depositEth: "0.3", maxRentDays: 60 },
  },
  {
    id: 10,
    category: 0,
    docSecret: "SO_DO_DAT_NEN_HO_TUYEN_LAM_DALAT",
    royaltyBps: 200,
    metadata: {
      name: "Đất nền biệt thự view Hồ Tuyền Lâm Đà Lạt",
      description:
        "Lô đất thổ cư 100% lưng tựa đồi thông, mặt hướng hồ Tuyền Lâm, đường nhựa ô tô tránh nhau. Đấu giá công khai onchain.",
      image: "/demo/assets/asset-10.jpg",
      location: "Phường 4, TP. Đà Lạt, Lâm Đồng",
      attributes: {
        "Diện tích": "320 m² (Full thổ cư)",
        "Mặt tiền": "16m x 20m",
        "Pháp lý": "Sổ đỏ riêng công chứng ngay",
        "Quy hoạch": "Đất ở biệt lập",
      },
    },
    attestations: [
      {
        attType: 0,
        verifierIndex: 1,
        summary: "Xác minh quy hoạch đất ở đô thị và mốc giới tọa độ VN-2000 chuẩn xác.",
      },
    ],
    listing: { kind: "auction", startPriceEth: "4.2", durationDays: 5 },
  },
  {
    id: 11,
    category: 0,
    docSecret: "SO_HONG_NHA_PHO_SALA_DAI_QUANG_MINH",
    royaltyBps: 200,
    metadata: {
      name: "Nhà phố thương mại Sala Đại Quang Minh",
      description:
        "Nhà phố 4 tầng trục đường Nguyễn Cơ Thạch, hoàn thiện nội thất cao cấp, thích hợp làm showroom hoặc trụ sở doanh nghiệp. Đang chờ thẩm định hồ sơ.",
      image: "/demo/assets/asset-11.jpg",
      location: "KĐT Sala, TP. Thủ Đức, TP.HCM",
      attributes: {
        "Diện tích": "140 m² (7m x 20m)",
        "Số phòng": "1 trệt 3 lầu + Thang máy",
        "Pháp lý": "Sổ hồng riêng",
        "Hiện trạng": "Đang chờ xác thực pháp lý",
      },
    },
    attestations: [],
    listing: { kind: "sale-eth", priceEth: "15.2", durationDays: 10 },
  },
  {
    id: 12,
    category: 0,
    docSecret: "SO_HONG_STUDIO_TAY_HO_VIEW_HO_2025",
    royaltyBps: 150,
    metadata: {
      name: "Studio Căn hộ Dịch vụ View Hồ Tây",
      description:
        "Căn hộ studio 48m² thiết kế tối giản Nhật Bản, ban công thoáng nhìn trực diện Hồ Tây, đầy đủ tiện nghi làm việc từ xa.",
      image: "/demo/assets/asset-12.jpg",
      location: "Quận Tây Hồ, Hà Nội",
      attributes: {
        "Diện tích": "48 m²",
        "Số phòng": "Studio + Ban công rộng",
        "Pháp lý": "Sổ hồng chính chủ",
        "Nội thất": "Full đồ cao cấp",
      },
    },
    attestations: [
      {
        attType: 0,
        verifierIndex: 1,
        summary: "Đã xác thực quyền sở hữu căn hộ và tiêu chuẩn PCCC tòa nhà.",
      },
    ],
    listing: { kind: "rent", dailyPriceEth: "0.025", depositEth: "0.1", maxRentDays: 30 },
  },

  // ======================== VEHICLES (CATEGORY 1) — 8 NEW ========================
  {
    id: 13,
    category: 1,
    docSecret: "DANG_KIEM_PORSCHE_911_CARRERA_S_992",
    royaltyBps: 300,
    metadata: {
      name: "Porsche 911 Carrera S (992) 2023",
      description:
        "Xe thể thao nhập khẩu chính hãng Porsche Việt Nam, màu Xám Crayon, gói Sport Chrono, ống xả thể thao, lịch sử hãng đầy đủ.",
      image: "/demo/assets/asset-13.jpg",
      location: "Quận 7, TP. Hồ Chí Minh",
      attributes: {
        "Số ODO": "6.850 km",
        "Năm sản xuất": "2023",
        "Biển số / Số khung": "51K-911.68 / WP0ZZZ99Z...",
        "Động cơ": "3.0L Twin-Turbo Flat-6 (450 HP)",
      },
    },
    attestations: [
      {
        attType: 2,
        verifierIndex: 1,
        summary: "Kiểm định 111 hạng mục Porsche Approved: khung gầm nguyên bản, sơn zin 100%.",
      },
      {
        attType: 0,
        verifierIndex: 1,
        summary: "Xác nhận giấy đăng ký xe chính chủ, không phạt nguội, không cầm cố.",
      },
    ],
    listing: { kind: "sale-eth", priceEth: "6.8", durationDays: 10 },
  },
  {
    id: 14,
    category: 1,
    docSecret: "DANG_KIEM_MERCEDES_S450_LUXURY_2024",
    royaltyBps: 250,
    metadata: {
      name: "Mercedes-Benz S 450 4MATIC Luxury 2024",
      description:
        "Sedan hạng sang đầu bảng thế hệ W223, nội thất da Nappa kem, âm thanh Burmester 3D, ghế thương gia massage đá nóng.",
      image: "/demo/assets/asset-14.jpg",
      location: "Quận Hoàn Kiếm, Hà Nội",
      attributes: {
        "Số ODO": "9.200 km",
        "Năm sản xuất": "2024",
        "Biển số / Số khung": "30K-668.88 / W1K223...",
        "Bảo hành": "Chính hãng đến 05/2027",
      },
    },
    attestations: [
      {
        attType: 2,
        verifierIndex: 1,
        summary: "Đã kiểm tra lịch sử OBD và xưởng dịch vụ Mercedes-Benz, ODO chuẩn xác.",
      },
    ],
    listing: { kind: "sale-vusdc", priceVusdc: "145000", durationDays: 10 },
  },
  {
    id: 15,
    category: 1,
    docSecret: "DANG_KIEM_BMW_X5_XDRIVE40I_MSPORT_2024",
    royaltyBps: 250,
    metadata: {
      name: "BMW X5 xDrive40i M Sport LCI 2024",
      description:
        "SUV 5+2 gầm cao động cơ B58 3.0L Mild-Hybrid, gói ngoại thất M Sport. Hỗ trợ thuê tự lái dài ngày qua ERC-4907 kèm bảo hiểm vật chất.",
      image: "/demo/assets/asset-15.jpg",
      location: "Quận Bình Thạnh, TP. Hồ Chí Minh",
      attributes: {
        "Số ODO": "14.100 km",
        "Năm sản xuất": "2024",
        "Biển số / Số khung": "51L-345.67 / WBAJU...",
        "Bảo hiểm": "Bảo hiểm 2 chiều toàn diện",
      },
    },
    attestations: [
      {
        attType: 2,
        verifierIndex: 1,
        summary: "Đăng kiểm còn hạn đến 2027, lốp run-flat và hệ thống treo khí nén hoạt động hoàn hảo.",
      },
    ],
    listing: { kind: "rent", dailyPriceEth: "0.09", depositEth: "0.4", maxRentDays: 14 },
  },
  {
    id: 16,
    category: 1,
    docSecret: "DANG_KIEM_DUCATI_PANIGALE_V4S_2024",
    royaltyBps: 300,
    metadata: {
      name: "Ducati Panigale V4 S Corse 2024",
      description:
        "Siêu mô tô 1.103cc 215 mã lực, phuộc điện tử Öhlins Smart EC 2.0, pô Akrapovič Full Titanium chính hãng, hải quan chính ngạch.",
      image: "/demo/assets/asset-16.jpg",
      location: "Quận 2, TP. Hồ Chí Minh",
      attributes: {
        "Số ODO": "2.150 km",
        "Năm sản xuất": "2024",
        "Biển số / Số khung": "59A3-388.99 / ZDMDA...",
        "Đồ chơi": "Pô Akrapovič Titan & Cánh gió Carbon",
      },
    },
    attestations: [
      {
        attType: 1,
        verifierIndex: 1,
        summary: "Xác thực xe nhập khẩu hải quan chính ngạch Ducati Việt Nam.",
      },
      {
        attType: 2,
        verifierIndex: 1,
        summary: "Kiểm tra ECU và khung sườn không lỗi, không đâm đổ.",
      },
    ],
    listing: { kind: "auction", startPriceEth: "1.1", durationDays: 4 },
  },
  {
    id: 17,
    category: 1,
    docSecret: "DANG_KIEM_TESLA_MODEL3_HIGHLAND_2025",
    royaltyBps: 250,
    metadata: {
      name: "Tesla Model 3 Highland Long Range AWD 2025",
      description:
        "Phiên bản nâng cấp Highland cách âm kính 2 lớp, tầm hoạt động 629 km WLTP, gói Enhanced Autopilot, thanh toán bằng VUSDC.",
      image: "/demo/assets/asset-17.jpg",
      location: "Quận Nam Từ Liêm, Hà Nội",
      attributes: {
        "Số ODO": "4.300 km",
        "Năm sản xuất": "2025",
        "Biển số / Số khung": "30M-102.03 / LRW3E7...",
        "Tình trạng pin": "99.4% SOH",
      },
    },
    attestations: [
      {
        attType: 2,
        verifierIndex: 1,
        summary: "Kiểm định hệ thống pin cao áp và phần mềm chính hãng không báo lỗi.",
      },
    ],
    listing: { kind: "sale-vusdc", priceVusdc: "48500", durationDays: 7 },
  },
  {
    id: 18,
    category: 1,
    docSecret: "DANG_KIEM_FORD_RANGER_RAPTOR_2024",
    royaltyBps: 200,
    metadata: {
      name: "Ford Ranger Raptor 2.0L Bi-Turbo 2024",
      description:
        "Bán tải hiệu năng cao phuộc FOX 2.5 inch, 7 chế độ địa hình, sẵn nắp thùng cuộn điện và lều nóc dã ngoại. Đang chờ xác thực đăng kiểm.",
      image: "/demo/assets/asset-18.jpg",
      location: "TP. Đà Nẵng",
      attributes: {
        "Số ODO": "18.600 km",
        "Năm sản xuất": "2024",
        "Biển số / Số khung": "43C-299.88 / MPBUMF...",
        "Phụ kiện": "Nắp thùng điện + Thanh thể thao",
      },
    },
    attestations: [],
    listing: { kind: "rent", dailyPriceEth: "0.04", depositEth: "0.2", maxRentDays: 21 },
  },
  {
    id: 19,
    category: 1,
    docSecret: "DANG_KIEM_DU_THUYEN_AZIMUT_45FT_2022",
    royaltyBps: 300,
    metadata: {
      name: "Du thuyền Azimut Flybridge 45ft (2022)",
      description:
        "Du thuyền cá nhân 2 cabin ngủ, 2 động cơ Cummins 480HP, neo đậu tại bến du thuyền Vạn Phúc / Ana Marina, hồ sơ đăng kiểm đường thủy đầy đủ.",
      image: "/demo/assets/asset-19.jpg",
      location: "TP. Nha Trang, Khánh Hòa",
      attributes: {
        "Số giờ máy": "340 giờ",
        "Năm sản xuất": "2022",
        "Số đăng ký": "KH-8868-DT",
        "Sức chứa": "12 hành khách",
      },
    },
    attestations: [
      {
        attType: 0,
        verifierIndex: 1,
        summary: "Xác nhận giấy chứng nhận đăng ký phương tiện thủy nội địa hợp lệ.",
      },
      {
        attType: 2,
        verifierIndex: 1,
        summary: "Kiểm định thân vỏ composite và 2 động cơ chính đạt chuẩn an toàn hàng hải.",
      },
    ],
    listing: { kind: "sale-eth", priceEth: "32", durationDays: 21 },
  },
  {
    id: 20,
    category: 1,
    docSecret: "VESPA_946_DRAGON_LIMITED_0428_2024",
    royaltyBps: 400,
    metadata: {
      name: "Vespa 946 Dragon Limited Edition (#0428/1888)",
      description:
        "Phiên bản giới hạn năm Giáp Thìn chỉ 1.888 chiếc toàn cầu, xe sưu tầm odo 12 km chưa lăn bánh ngoài phố, kèm áo khoác Varsity chính hãng.",
      image: "/demo/assets/asset-20.jpg",
      location: "Quận 3, TP. Hồ Chí Minh",
      attributes: {
        "Số ODO": "12 km (Sưu tầm)",
        "Năm sản xuất": "2024",
        "Số thứ tự": "0428 / 1888",
        "Phụ kiện": "Fullbox + Áo khoác Dragon Varsity",
      },
    },
    attestations: [
      {
        attType: 1,
        verifierIndex: 1,
        summary: "Xác thực số khung, số máy và chứng nhận phiên bản giới hạn Piaggio Italy.",
      },
    ],
    listing: { kind: "auction", startPriceEth: "0.65", durationDays: 4 },
  },

  // ======================== ELECTRONICS (CATEGORY 2) — 8 NEW ========================
  {
    id: 21,
    category: 2,
    docSecret: "LEICA_M11P_BLACK_SN_5829104",
    royaltyBps: 300,
    metadata: {
      name: "Leica M11-P Matte Black + Summilux-M 35mm f/1.4",
      description:
        "Máy ảnh rangefinder tích hợp Content Credentials bảo mật phần cứng, kèm ống kính Summilux 35mm FLE II, mới 99.9% fullbox giấy tờ Leica Store.",
      image: "/demo/assets/asset-21.jpg",
      location: "Quận 1, TP. Hồ Chí Minh",
      attributes: {
        Serial: "5829104 / Lens 4920118",
        "Cấu hình": "60MP Full-frame BSI CMOS / 256GB",
        "Bảo hành": "Leica Việt Nam đến 11/2027",
        "Số shot": "420 shots",
      },
    },
    attestations: [
      {
        attType: 1,
        verifierIndex: 2,
        summary: "Xác thực số serial thân máy và ống kính chính hãng Leica Camera AG.",
      },
    ],
    listing: { kind: "sale-eth", priceEth: "2.4", durationDays: 7 },
  },
  {
    id: 22,
    category: 2,
    docSecret: "SONY_ALPHA_A1_II_BODY_VN_774120",
    royaltyBps: 200,
    metadata: {
      name: "Sony Alpha A1 II Full-frame Mirrorless Body",
      description:
        "Flagship 50.1MP chụp liên tiếp 30fps không blackout, quay 8K 30p, chống rung 8.5 stops. Kèm 2 thẻ CFexpress Type A 320GB.",
      image: "/demo/assets/asset-22.jpg",
      location: "Quận Ba Đình, Hà Nội",
      attributes: {
        Serial: "SN-A1M2-774120",
        "Cấu hình": "50.1MP Stacked Exmor RS / AI AF",
        "Bảo hành": "Sony Việt Nam 22 tháng",
        "Phụ kiện": "Fullbox + 2 thẻ CFexpress 320GB",
      },
    },
    attestations: [
      {
        attType: 1,
        verifierIndex: 2,
        summary: "Kiểm tra cảm biến sạch không điểm chết, khớp mã bảo hành điện tử Sony VN.",
      },
    ],
    listing: { kind: "sale-vusdc", priceVusdc: "6200", durationDays: 7 },
  },
  {
    id: 23,
    category: 2,
    docSecret: "IPHONE_16_PRO_MAX_1TB_DESERT_VN",
    royaltyBps: 150,
    metadata: {
      name: "iPhone 16 Pro Max 1TB Desert Titanium VN/A",
      description:
        "Máy chính hãng VN/A dung lượng cao nhất 1TB, pin 100% nguyên bản chưa qua sửa chữa, đầy đủ hộp và hóa đơn VAT điện tử.",
      image: "/demo/assets/asset-23.jpg",
      location: "Quận Thanh Xuân, Hà Nội",
      attributes: {
        Serial: "F2LZN9812VN",
        "Cấu hình": "Chip A18 Pro / 1TB / Desert Titanium",
        "Bảo hành": "Apple VN đến 10/2026",
        "Tình trạng pin": "100% (18 chu kỳ sạc)",
      },
    },
    attestations: [
      {
        attType: 1,
        verifierIndex: 2,
        summary: "Đối chiếu IMEI sạch không khóa iCloud, không nợ cước, zin áp suất 100%.",
      },
    ],
    listing: { kind: "sale-vusdc", priceVusdc: "1480", durationDays: 5 },
  },
  {
    id: 24,
    category: 2,
    docSecret: "DJI_INSPIRE_3_CINEMA_8K_SN_99201",
    royaltyBps: 250,
    metadata: {
      name: "DJI Inspire 3 Cinema Drone 8K Full-Frame",
      description:
        "Flycam điện ảnh chuyên nghiệp cảm biến Zenmuse X9-8K Air, định vị RTK centimet, kèm 6 pin TB51 và vali cứng chính hãng.",
      image: "/demo/assets/asset-24.jpg",
      location: "Quận Phú Nhuận, TP. Hồ Chí Minh",
      attributes: {
        Serial: "1581F6N824099201",
        "Cấu hình": "Zenmuse X9-8K Air / CinemaDNG & ProRes RAW",
        "Bảo hành": "DJI Care Enterprise còn 14 tháng",
        "Số giờ bay": "18.5 giờ",
      },
    },
    attestations: [
      {
        attType: 2,
        verifierIndex: 2,
        summary: "Kiểm định log chuyến bay sạch, không va chạm, gimbal và RTK hoạt động chuẩn.",
      },
    ],
    listing: { kind: "sale-eth", priceEth: "4.1", durationDays: 10 },
  },
  {
    id: 25,
    category: 2,
    docSecret: "APPLE_VISION_PRO_1TB_TRAVEL_CASE",
    royaltyBps: 200,
    metadata: {
      name: "Apple Vision Pro 1TB + Travel Case Chính hãng",
      description:
        "Kính thực tế hỗn hợp Spatial Computing bản 1TB kèm hộp du lịch Apple, dây Solo Knit & Dual Loop đầy đủ. Đang chờ thẩm định Serial.",
      image: "/demo/assets/asset-25.jpg",
      location: "Quận 10, TP. Hồ Chí Minh",
      attributes: {
        Serial: "G0NVP1TB8841",
        "Cấu hình": "Apple M2 + R1 / 1TB / Micro-OLED 23MP",
        "Bảo hành": "AppleCare+ quốc tế",
        "Phụ kiện": "Fullbox + Travel Case + Pin dự phòng",
      },
    },
    attestations: [],
    listing: { kind: "sale-vusdc", priceVusdc: "3400", durationDays: 7 },
  },
  {
    id: 26,
    category: 2,
    docSecret: "FOCAL_UTOPIA_2022_FRANCE_SN_4412",
    royaltyBps: 300,
    metadata: {
      name: "Tai nghe Audiophile Focal Utopia 2022 (Made in France)",
      description:
        "Tai nghe tham chiếu màng loa Beryllium nguyên chất chế tác thủ công tại Pháp, kèm dây balanced XLR 4-pin và hộp da cao cấp.",
      image: "/demo/assets/asset-26.jpg",
      location: "Quận Hai Bà Trưng, Hà Nội",
      attributes: {
        Serial: "A1B2C3-FOCAL-4412",
        "Cấu hình": "Driver 40mm Pure Beryllium / 80 Ohm",
        "Bảo hành": "Chính hãng 3 năm",
        "Xuất xứ": "Saint-Étienne, Pháp",
      },
    },
    attestations: [
      {
        attType: 1,
        verifierIndex: 2,
        summary: "Giám định driver Beryllium cân bằng hai kênh và chứng từ nhập khẩu chính hãng.",
      },
    ],
    listing: { kind: "auction", startPriceEth: "0.95", durationDays: 3 },
  },
  {
    id: 27,
    category: 2,
    docSecret: "WORKSTATION_RTX4090_AI_RIG_2025",
    royaltyBps: 200,
    metadata: {
      name: "Workstation AI RTX 4090 24GB + Ryzen 9 9950X Custom",
      description:
        "Máy trạm huấn luyện AI và dựng phim 3D tản nhiệt nước custom, RAM 128GB DDR5 ECC, SSD NVMe Gen5 4TB, kiểm định tải 100% ổn định.",
      image: "/demo/assets/asset-27.jpg",
      location: "Quận Tân Bình, TP. Hồ Chí Minh",
      attributes: {
        Serial: "WS-AI-4090-2025VN",
        "Cấu hình": "Ryzen 9 9950X / RTX 4090 24GB / 128GB RAM",
        "Bảo hành": "Linh kiện chính hãng 30 tháng",
        "Nguồn": "1300W 80+ Platinum ATX 3.1",
      },
    },
    attestations: [
      {
        attType: 2,
        verifierIndex: 2,
        summary: "Stress-test FurMark & Prime95 4 giờ liên tục đạt nhiệt độ chuẩn dưới 68°C.",
      },
    ],
    listing: { kind: "sale-vusdc", priceVusdc: "5400", durationDays: 7 },
  },
  {
    id: 28,
    category: 2,
    docSecret: "IPAD_PRO_13_M4_2TB_NANO_TEXTURE",
    royaltyBps: 150,
    metadata: {
      name: "iPad Pro 13 M4 OLED 2TB Nano-Texture + Magic Keyboard",
      description:
        "Phiên bản kính chống lóa Nano-Texture, 5G + Wi-Fi, kèm bàn phím Magic Keyboard nhôm và Apple Pencil Pro. Chờ xác thực thiết bị.",
      image: "/demo/assets/asset-28.jpg",
      location: "TP. Cần Thơ",
      attributes: {
        Serial: "DLXM4PRO2TB99",
        "Cấu hình": "Apple M4 10-core / 16GB RAM / 2TB",
        "Bảo hành": "Apple VN còn 10 tháng",
        "Phụ kiện": "Magic Keyboard + Apple Pencil Pro",
      },
    },
    attestations: [],
    listing: { kind: "sale-vusdc", priceVusdc: "2150", durationDays: 5 },
  },

  // ======================== LUXURY (CATEGORY 3) — 8 NEW ========================
  {
    id: 29,
    category: 3,
    docSecret: "ROLEX_SUBMARINER_126610LN_2024_SN",
    royaltyBps: 400,
    metadata: {
      name: "Rolex Submariner Date 126610LN Fullset 2024",
      description:
        "Biểu tượng đồng hồ lặn vỏ thép Oystersteel 41mm, niềng Cerachrom đen, máy Calibre 3235 trữ cót 70 giờ, đầy đủ hộp sổ thẻ NFC.",
      image: "/demo/assets/asset-29.jpg",
      location: "Quận 1, TP. Hồ Chí Minh",
      attributes: {
        "Thương hiệu": "Rolex",
        Serial: "126610LN / 7K92M418",
        "Phụ kiện": "Fullbox, thẻ NFC 2024, đủ mắt dây",
        "Tình trạng": "Like new 99%, chưa đánh bóng",
      },
    },
    attestations: [
      {
        attType: 1,
        verifierIndex: 2,
        summary: "Giám định máy Calibre 3235, kính sapphire laser crown và thẻ bảo hành NFC chính hãng.",
      },
    ],
    listing: { kind: "sale-eth", priceEth: "4.8", durationDays: 7 },
  },
  {
    id: 30,
    category: 3,
    docSecret: "PATEK_PHILIPPE_NAUTILUS_5711_1A_010",
    royaltyBps: 500,
    metadata: {
      name: "Patek Philippe Nautilus 5711/1A-010 Blue Dial",
      description:
        "Mẫu đồng hồ thể thao huyền thoại đã ngừng sản xuất, mặt xanh chuyển sắc biểu tượng, đầy đủ Certificate of Origin và hộp gỗ Patek.",
      image: "/demo/assets/asset-30.jpg",
      location: "Quận Hoàn Kiếm, Hà Nội",
      attributes: {
        "Thương hiệu": "Patek Philippe",
        Serial: "5711/1A-010 / Mov 7124891",
        "Phụ kiện": "Hộp gỗ + Certificate of Origin + Sổ",
        "Bộ máy": "Calibre 26-330 S C Automatic",
      },
    },
    attestations: [
      {
        attType: 1,
        verifierIndex: 2,
        summary: "Xác thực tuyệt đối bộ máy, dấu ấn Patek Philippe Seal và giấy khai sinh gốc.",
      },
    ],
    listing: { kind: "auction", startPriceEth: "12.5", durationDays: 5 },
  },
  {
    id: 31,
    category: 3,
    docSecret: "HERMES_BIRKIN_30_TOGO_GOLD_GHW_B",
    royaltyBps: 400,
    metadata: {
      name: "Hermès Birkin 30 Da Togo Màu Gold Khóa Vàng",
      description:
        "Túi xách thủ công kinh điển da bê Togo màu Gold kết hợp khóa vàng 18K (GHW), Stamp B (2023), đầy đủ hóa đơn Paris, túi dustbag và raincover.",
      image: "/demo/assets/asset-31.jpg",
      location: "Quận 1, TP. Hồ Chí Minh",
      attributes: {
        "Thương hiệu": "Hermès Paris",
        Serial: "Stamp B / Artisan Code 42T",
        "Phụ kiện": "Fullbox, Bill Paris, Clochette, Lock & Keys",
        "Chất liệu": "Da Togo nguyên bản, khóa Gold",
      },
    },
    attestations: [
      {
        attType: 1,
        verifierIndex: 2,
        summary: "Đã kiểm định Entrupy & chuyên gia da thủ công: đường khâu yên ngựa và khóa chuẩn 100%.",
      },
    ],
    listing: { kind: "sale-eth", priceEth: "8.2", durationDays: 10 },
  },
  {
    id: 32,
    category: 3,
    docSecret: "CHANEL_CLASSIC_FLAP_MEDIUM_CAVIAR",
    royaltyBps: 350,
    metadata: {
      name: "Chanel Classic Flap Medium Da Caviar Đen Khóa Vàng",
      description:
        "Thiết kế biểu tượng kích thước 25.5cm da Caviar chống trầy bền bỉ, phiên bản gắn chip điện tử Microchip, thanh toán an toàn bằng VUSDC.",
      image: "/demo/assets/asset-32.jpg",
      location: "Quận Đống Đa, Hà Nội",
      attributes: {
        "Thương hiệu": "Chanel",
        Serial: "Microchip E8K4291A",
        "Phụ kiện": "Fullbox, hoa trà, túi vải, hóa đơn",
        "Kích thước": "25.5 x 15.5 x 6.5 cm",
      },
    },
    attestations: [
      {
        attType: 1,
        verifierIndex: 2,
        summary: "Xác thực chip kim loại chính hãng và độ nguyên bản của da Caviar.",
      },
    ],
    listing: { kind: "sale-vusdc", priceVusdc: "9800", durationDays: 7 },
  },
  {
    id: 33,
    category: 3,
    docSecret: "GIA_DIAMOND_RING_205CT_D_VVS1_PT950",
    royaltyBps: 350,
    metadata: {
      name: "Nhẫn Kim Cương GIA 2.05ct D-VVS1 Vỏ Bạch Kim PT950",
      description:
        "Viên chủ kim cương tự nhiên 2.05 carat nước D trắng tinh khiết, độ sạch VVS1, giác cắt 3EX Excellent không huỳnh quang, kèm giấy kiểm định GIA.",
      image: "/demo/assets/asset-33.jpg",
      location: "Quận 3, TP. Hồ Chí Minh",
      attributes: {
        "Thương hiệu": "GIA Certified Fine Jewelry",
        Serial: "GIA #2486910324",
        "Phụ kiện": "Giấy kiểm định GIA gốc + Hộp nhung",
        "Thông số": "2.05ct / Color D / VVS1 / 3EX None",
      },
    },
    attestations: [
      {
        attType: 1,
        verifierIndex: 2,
        summary: "Soi mã số cạnh laser trùng khớp 100% với hồ sơ trực tuyến GIA.",
      },
    ],
    listing: { kind: "sale-eth", priceEth: "5.6", durationDays: 7 },
  },
  {
    id: 34,
    category: 3,
    docSecret: "CARTIER_LOVE_BRACELET_18K_YG_SZ17",
    royaltyBps: 300,
    metadata: {
      name: "Vòng tay Cartier Love Bracelet 18K Yellow Gold Size 17",
      description:
        "Phiên bản Classic vàng vàng 18K nguyên khối size 17 kèm tua vít chính hãng và hộp đỏ Cartier. Đang chờ đơn vị giám định xác thực.",
      image: "/demo/assets/asset-34.jpg",
      location: "Quận Hải Châu, Đà Nẵng",
      attributes: {
        "Thương hiệu": "Cartier",
        Serial: "CRT-LV-17-9942K",
        "Phụ kiện": "Fullbox, Tua vít vàng, Chứng nhận",
        "Chất liệu": "Vàng 18K (750) - 32.8 gram",
      },
    },
    attestations: [],
    listing: { kind: "sale-vusdc", priceVusdc: "6900", durationDays: 7 },
  },
  {
    id: 35,
    category: 3,
    docSecret: "NIKE_AIR_JORDAN_1_DIOR_HIGH_0912",
    royaltyBps: 400,
    metadata: {
      name: "Nike Air Jordan 1 Retro High Dior Limited (#0912/8500)",
      description:
        "Siêu phẩm hợp tác Nike x Dior sản xuất tại Ý từ da bê cao cấp, mới Deadstock 100% chưa chạm đất, size EU 42.5, đấu giá onchain.",
      image: "/demo/assets/asset-35.jpg",
      location: "Quận 1, TP. Hồ Chí Minh",
      attributes: {
        "Thương hiệu": "Dior x Air Jordan",
        Serial: "CN8607-002 / #0912/8500",
        "Phụ kiện": "Fullbox xanh, dustbag, móc khóa Jumpman",
        "Kích cỡ": "US 9 / EU 42.5 (Deadstock)",
      },
    },
    attestations: [
      {
        attType: 1,
        verifierIndex: 2,
        summary: "Xác thực chất liệu da Ý, đế băng trong suốt và tem số thứ tự giới hạn chính hãng.",
      },
    ],
    listing: { kind: "auction", startPriceEth: "1.9", durationDays: 4 },
  },
  {
    id: 36,
    category: 3,
    docSecret: "MACALLAN_25_SHERRY_OAK_2023_RELEASE",
    royaltyBps: 300,
    metadata: {
      name: "Rượu Single Malt Macallan 25 Years Old Sherry Oak",
      description:
        "Phiên bản phát hành 2023 ủ trọn 25 năm trong thùng gỗ sồi Sherry Oloroso Tây Ban Nha, nguyên seal hộp gỗ và tem chống giả NFC.",
      image: "/demo/assets/asset-36.jpg",
      location: "Quận Tây Hồ, Hà Nội",
      attributes: {
        "Thương hiệu": "The Macallan",
        Serial: "MAC25-2023-UK881",
        "Phụ kiện": "Hộp gỗ trưng bày + Túi vải gốc",
        "Dung tích / Nồng độ": "700ml / 43% ABV",
      },
    },
    attestations: [
      {
        attType: 1,
        verifierIndex: 2,
        summary: "Xác thực tem nhập khẩu chính ngạch, mực rượu chuẩn cổ chai và seal nguyên vẹn.",
      },
    ],
    listing: { kind: "sale-vusdc", priceVusdc: "2850", durationDays: 7 },
  },

  // ======================== DIGITAL ASSETS (CATEGORY 4) — 7 NEW ========================
  {
    id: 37,
    category: 4,
    docSecret: "LICENSE_ENTERPRISE_SAAS_UIKIT_V4",
    royaltyBps: 500,
    metadata: {
      name: "Enterprise SaaS Design System & React UI Kit (Commercial)",
      description:
        "Bộ thư viện 450+ component Figma & React/Tailwind chuẩn doanh nghiệp kèm giấy phép thương mại không giới hạn dự án cho studio.",
      image: "/demo/assets/asset-37.jpg",
      location: "Toàn cầu (Chuyển giao số)",
      attributes: {
        "Định dạng": "Commercial Unlimited License",
        "Phiên bản": "v4.2 (Figma + Next.js 15)",
        "Cập nhật": "Trọn đời qua GitHub Private",
        "Bản quyền": "Chứng thực SHA-256 mã nguồn",
      },
    },
    attestations: [
      {
        attType: 1,
        verifierIndex: 0,
        summary: "Xác nhận quyền tác giả phần mềm và tính toàn vẹn gói phát hành v4.2.",
      },
    ],
    listing: { kind: "sale-vusdc", priceVusdc: "850", durationDays: 7 },
  },
  {
    id: 38,
    category: 4,
    docSecret: "DOMAIN_RIGHTS_VERIASSET_VN_2026",
    royaltyBps: 300,
    metadata: {
      name: "Tên miền Thương hiệu Cao cấp veriasset.vn",
      description:
        "Quyền chuyển nhượng tên miền quốc gia ngắn gọn, giàu giá trị thương hiệu trong lĩnh vực RWA & Web3. Đấu giá công khai kèm Escrow bảo vệ chuyển nhượng EPP.",
      image: "/demo/assets/asset-38.jpg",
      location: "VNNIC / Việt Nam",
      attributes: {
        "Định dạng": "Quyền sở hữu tên miền .VN",
        "Phiên bản": "Gia hạn đến 2030",
        "Chuyển nhượng": "Hỗ trợ thủ tục sang tên tại Nhà đăng ký",
        "Bảo vệ": "Smart Escrow giải ngân sau khi đổi chủ WHOIS",
      },
    },
    attestations: [
      {
        attType: 0,
        verifierIndex: 0,
        summary: "Xác thực bản ghi TXT DNS và quyền quản trị hợp pháp của chủ sở hữu tên miền.",
      },
    ],
    listing: { kind: "auction", startPriceEth: "1.2", durationDays: 5 },
  },
  {
    id: 39,
    category: 4,
    docSecret: "UE5_ARCHVIZ_500_MODELS_PACK_2025",
    royaltyBps: 400,
    metadata: {
      name: "Gói 500+ Model Kiến trúc 3D Unreal Engine 5 (Nanite)",
      description:
        "Thư viện nội thất và vật liệu PBR 8K tối ưu Lumen/Nanite cho studio diễn họa kiến trúc. Hỗ trợ thuê quyền sử dụng theo ngày qua ERC-4907.",
      image: "/demo/assets/asset-39.jpg",
      location: "Toàn cầu (Cloud Vault)",
      attributes: {
        "Định dạng": "UE5.4 / Blender / FBX + 8K Textures",
        "Phiên bản": "ArchViz Pro 2025",
        "Số lượng": "520+ Assets chuẩn tỷ lệ thực",
        "Hình thức": "Thuê bản quyền dự án ERC-4907",
      },
    },
    attestations: [
      {
        attType: 1,
        verifierIndex: 0,
        summary: "Kiểm định bản quyền tài sản 3D sạch, không chứa model sao chép trái phép.",
      },
    ],
    listing: { kind: "rent", dailyPriceEth: "0.015", depositEth: "0.05", maxRentDays: 30 },
  },
  {
    id: 40,
    category: 4,
    docSecret: "MUSIC_SYNC_RIGHTS_120_CINEMATIC_TRACKS",
    royaltyBps: 500,
    metadata: {
      name: "Bản quyền Thương mại 120 Track Nhạc Lofi & Cinematic",
      description:
        "Trọn bộ 120 bản nhạc gốc chuẩn WAV 24-bit/96kHz kèm file Stems, chuyển nhượng quyền Sync & Broadcast không giới hạn cho YouTube, Game và Phim.",
      image: "/demo/assets/asset-40.jpg",
      location: "TP. Hồ Chí Minh (Digital IP)",
      attributes: {
        "Định dạng": "WAV 24-bit + Full Stems + Sync License",
        "Phiên bản": "Master Collection Vol. 1–4",
        "Bản quyền": "100% Royalty-Free sau chuyển nhượng",
        "Thời lượng": "6 giờ 20 phút âm thanh gốc",
      },
    },
    attestations: [
      {
        attType: 0,
        verifierIndex: 0,
        summary: "Xác thực quyền tác giả âm nhạc gốc và không vi phạm Content ID.",
      },
    ],
    listing: { kind: "sale-vusdc", priceVusdc: "1200", durationDays: 7 },
  },
  {
    id: 41,
    category: 4,
    docSecret: "DATASET_MEDICAL_XRAY_100K_LABELED_V2",
    royaltyBps: 300,
    metadata: {
      name: "Bộ Dataset AI Y tế 100K Ảnh X-Quang Gán nhãn (Ẩn danh)",
      description:
        "Tập dữ liệu huấn luyện mô hình chẩn đoán hình ảnh đã ẩn danh hoàn toàn thông tin bệnh nhân, kiểm duyệt bởi 5 bác sĩ chuyên khoa. Cho thuê quyền truy cập ERC-4907.",
      image: "/demo/assets/asset-41.jpg",
      location: "Hà Nội (Research Data Vault)",
      attributes: {
        "Định dạng": "DICOM / PNG + COCO JSON Labels",
        "Phiên bản": "v2.4 (100.000 mẫu)",
        "Tuân thủ": "Ẩn danh 100% chuẩn HIPAA/GDPR",
        "Độ chính xác nhãn": "99.2% đồng thuận chuyên gia",
      },
    },
    attestations: [
      {
        attType: 2,
        verifierIndex: 0,
        summary: "Kiểm định chất lượng phân bố dữ liệu và quy trình ẩn danh y tế đạt chuẩn.",
      },
    ],
    listing: { kind: "rent", dailyPriceEth: "0.06", depositEth: "0.2", maxRentDays: 14 },
  },
  {
    id: 42,
    category: 4,
    docSecret: "INDIE_GAME_IP_NEON_DRIFTER_SOURCE",
    royaltyBps: 500,
    metadata: {
      name: "Mã nguồn & Quyền sở hữu IP Game Indie Cyberpunk 2D",
      description:
        "Toàn bộ source code Unity hoàn chỉnh (12 màn chơi, hệ thống boss, pixel art gốc và soundtrack), sẵn sàng phát hành Steam/Mobile. Đang chờ thẩm định mã nguồn.",
      image: "/demo/assets/asset-42.jpg",
      location: "TP. Đà Nẵng (Digital IP)",
      attributes: {
        "Định dạng": "Full IP Transfer + Unity 6 Source",
        "Phiên bản": "Gold Master v1.0",
        "Tài sản kèm": "Sprite sheets, Audio, Marketing Kit",
        "Trạng thái": "Chờ thẩm định bản quyền",
      },
    },
    attestations: [],
    listing: { kind: "sale-eth", priceEth: "3.2", durationDays: 10 },
  },
  {
    id: 43,
    category: 4,
    docSecret: "GPU_CLUSTER_H100_RENTAL_PASS_12M",
    royaltyBps: 200,
    metadata: {
      name: "Quyền thuê Cụm Server 4x NVIDIA H100 AI Compute",
      description:
        "Hộ chiếu cấp quyền truy cập SSH/Kubernetes chuyên biệt trên cụm 4x H100 80GB SXM5 băng thông InfiniBand, thuê theo ngày linh hoạt qua ERC-4907.",
      image: "/demo/assets/asset-43.jpg",
      location: "Singapore / Việt Nam Tier-3 DC",
      attributes: {
        "Định dạng": "ERC-4907 Compute Access Pass",
        "Phiên bản": "4x H100 80GB / 512GB RAM / 10TB NVMe",
        "SLA Uptime": "99.95% cam kết",
        "Kết nối": "10 Gbps Dedicated",
      },
    },
    attestations: [
      {
        attType: 1,
        verifierIndex: 0,
        summary: "Xác thực hạ tầng phần cứng cụm GPU tại Data Center đạt chuẩn Tier-3.",
      },
    ],
    listing: { kind: "rent", dailyPriceEth: "0.04", depositEth: "0.15", maxRentDays: 30 },
  },

  // ======================== OTHER COLLECTIBLES & HIGH-VALUE (CATEGORY 5) — 7 NEW ========================
  {
    id: 44,
    category: 5,
    docSecret: "FINE_ART_PHO_CO_CHIEU_THU_NGUYEN_MINH",
    royaltyBps: 750,
    metadata: {
      name: "Tranh Sơn Dầu \"Phố Cổ Chiều Thu\" — Họa sĩ Nguyễn Minh",
      description:
        "Tác phẩm độc bản sáng tác năm 2024 trên toan Bỉ 120x90cm, kèm giấy chứng nhận bản quyền có chữ ký tươi của họa sĩ và royalty 7.5% ERC-2981.",
      image: "/demo/assets/asset-44.jpg",
      location: "Quận Hoàn Kiếm, Hà Nội",
      attributes: {
        "Tình trạng": "Độc bản 1/1 (Mới hoàn thiện)",
        "Ghi chú": "Sơn dầu trên toan Bỉ, 120 x 90 cm",
        "Tác giả": "Họa sĩ Nguyễn Minh (Hội Mỹ thuật VN)",
        "Chứng thư": "COA có chữ ký gốc + Khung gỗ sồi",
      },
    },
    attestations: [
      {
        attType: 1,
        verifierIndex: 0,
        summary: "Xác thực tác phẩm độc bản trực tiếp từ xưởng họa sĩ và hồ sơ trưng bày.",
      },
    ],
    listing: { kind: "auction", startPriceEth: "1.4", durationDays: 5 },
  },
  {
    id: 45,
    category: 5,
    docSecret: "STEINWAY_GRAND_PIANO_MODEL_B211_SN",
    royaltyBps: 250,
    metadata: {
      name: "Đàn Grand Piano Steinway & Sons Model B-211 (Hamburg)",
      description:
        "Cây đại dương cầm hòa nhạc chuẩn phòng thu dài 211cm chế tác tại Hamburg (Đức), bảng cộng hưởng gỗ Vân sam Sitka nguyên bản, âm sắc vang ấm.",
      image: "/demo/assets/asset-45.jpg",
      location: "Quận 3, TP. Hồ Chí Minh",
      attributes: {
        "Tình trạng": "Xuất sắc 98% (Bảo dưỡng định kỳ)",
        "Ghi chú": "Serial #598412 — Made in Hamburg",
        "Kích thước": "Dài 211 cm / Rộng 148 cm",
        "Phụ kiện": "Ghế da thủy lực + Chứng nhận Steinway",
      },
    },
    attestations: [
      {
        attType: 1,
        verifierIndex: 0,
        summary: "Xác thực số serial chế tác tại nhà máy Steinway Hamburg năm 2016.",
      },
      {
        attType: 2,
        verifierIndex: 0,
        summary: "Kỹ thuật viên chỉnh dây xác nhận soundboard không nứt, búa nỉ nguyên zin.",
      },
    ],
    listing: { kind: "sale-eth", priceEth: "14.5", durationDays: 14 },
  },
  {
    id: 46,
    category: 5,
    docSecret: "FENDER_CUSTOM_SHOP_1959_STRAT_RELIC",
    royaltyBps: 300,
    metadata: {
      name: "Guitar Fender Custom Shop 1959 Stratocaster Journeyman",
      description:
        "Đàn guitar điện chế tác thủ công tại Corona California, pickup Hand-Wound Fat '50s, cần gỗ Roasted Maple, kèm hộp Tweed và giấy Floor Traveler.",
      image: "/demo/assets/asset-46.jpg",
      location: "Quận Cầu Giấy, Hà Nội",
      attributes: {
        "Tình trạng": "Mới 99% (Journeyman Relic)",
        "Ghi chú": "Serial CZ564821 — Made in USA",
        "Phụ kiện": "Hộp cứng Tweed + COA + Floor Traveler",
        "Pickup": "Hand-Wound Custom Shop '50s",
      },
    },
    attestations: [
      {
        attType: 1,
        verifierIndex: 0,
        summary: "Đối chiếu giấy chứng nhận Custom Shop COA và thông số kỹ thuật trùng khớp.",
      },
    ],
    listing: { kind: "sale-vusdc", priceVusdc: "4600", durationDays: 7 },
  },
  {
    id: 47,
    category: 5,
    docSecret: "LA_MARZOCCO_LINEA_MICRA_DUAL_BOILER",
    royaltyBps: 200,
    metadata: {
      name: "Máy pha Cà phê La Marzocco Linea Micra (Made in Italy)",
      description:
        "Máy pha espresso 2 nồi hơi thép không gỉ chế tác thủ công tại Florence, kết nối ứng dụng chỉnh nhiệt độ PID, tặng kèm máy xay Mazzer. Chờ thẩm định.",
      image: "/demo/assets/asset-47.jpg",
      location: "Quận Bình Thạnh, TP. Hồ Chí Minh",
      attributes: {
        "Tình trạng": "Like new 99% (Dùng gia đình)",
        "Ghi chú": "Dual Boiler / Rotary Pump / 220V",
        "Xuất xứ": "Florence, Italy",
        "Phụ kiện": "Fullbox + Tay pha Convertible + Tamper",
      },
    },
    attestations: [],
    listing: { kind: "sale-vusdc", priceVusdc: "3900", durationDays: 7 },
  },
  {
    id: 48,
    category: 5,
    docSecret: "PINARELLO_DOGMA_F_DURA_ACE_DI2_2024",
    royaltyBps: 250,
    metadata: {
      name: "Xe đạp Đua Carbon Pinarello Dogma F Dura-Ace Di2 2024",
      description:
        "Khung carbon TorayCa T1100 1K siêu nhẹ 6.8kg, bộ truyền động điện tử Shimano Dura-Ace Di2 12s, cặp bánh Princeton CarbonWorks. Cho thuê trải nghiệm giải đấu.",
      image: "/demo/assets/asset-48.jpg",
      location: "Quận 2, TP. Hồ Chí Minh",
      attributes: {
        "Tình trạng": "Mới 98%, vừa bảo dưỡng toàn bộ",
        "Ghi chú": "Size 53 / Trọng lượng 6.8 kg",
        "Groupset": "Shimano Dura-Ace R9270 Di2 12-speed",
        "Khung": "TorayCa T1100 1K Dream Carbon",
      },
    },
    attestations: [
      {
        attType: 2,
        verifierIndex: 0,
        summary: "Kiểm tra siêu âm khung carbon không nứt gãy, pin Di2 và hệ thống phanh đĩa đạt chuẩn.",
      },
    ],
    listing: { kind: "rent", dailyPriceEth: "0.02", depositEth: "0.1", maxRentDays: 14 },
  },
  {
    id: 49,
    category: 5,
    docSecret: "BINH_GOM_CHU_DAU_VE_VANG_24K_NGHE_NHAN",
    royaltyBps: 500,
    metadata: {
      name: "Bình Hút Lộc Gốm Chu Đậu Vẽ Vàng 24K Nghệ Nhân",
      description:
        "Tác phẩm gốm mỹ nghệ men rạn cổ truyền Hải Dương vẽ tay họa tiết Tứ Cảnh và dát vàng ròng 24K nung 3 lần lửa, kèm giấy chứng nhận nghệ nhân.",
      image: "/demo/assets/asset-49.jpg",
      location: "TP. Hải Dương / Hà Nội",
      attributes: {
        "Tình trạng": "Nguyên vẹn 100%, phiên bản đánh số 08/20",
        "Ghi chú": "Cao 52 cm — Dát vàng 24K thủ công",
        "Xuất xứ": "Làng nghề Gốm Chu Đậu, Hải Dương",
        "Phụ kiện": "Đế gỗ hương + Hộp gấm + Chứng thư",
      },
    },
    attestations: [
      {
        attType: 1,
        verifierIndex: 0,
        summary: "Xác nhận nguồn gốc tác phẩm chế tác tại làng nghề Chu Đậu và hàm lượng vàng 24K.",
      },
    ],
    listing: { kind: "sale-eth", priceEth: "0.9", durationDays: 7 },
  },
  {
    id: 50,
    category: 5,
    docSecret: "INDOCHINA_GOLD_COINS_PCGS_1900_1945",
    royaltyBps: 300,
    metadata: {
      name: "Bộ Sưu Tập 10 Đồng Xu Cổ Đông Dương 1900–1945 (PCGS)",
      description:
        "Bộ 10 đồng xu bạc & vàng lịch sử Đông Dương đã được đóng hộp chấm điểm bảo tồn PCGS MS62–MS64, kèm mã tra cứu chứng thư quốc tế. Đang chờ xác thực.",
      image: "/demo/assets/asset-50.jpg",
      location: "Quận 5, TP. Hồ Chí Minh",
      attributes: {
        "Tình trạng": "Đóng slab niêm phong PCGS MS62–MS64",
        "Ghi chú": "10 đồng xu tuyển chọn giai đoạn 1900–1945",
        "Chứng nhận": "Mã Cert PCGS tra cứu toàn cầu",
        "Phụ kiện": "Hộp trưng bày gỗ óc chó chống ẩm",
      },
    },
    attestations: [],
    listing: { kind: "sale-eth", priceEth: "2.8", durationDays: 7 },
  },
];
