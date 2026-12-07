export type AssetCategoryId = 0 | 1 | 2 | 3 | 4 | 5;

export interface CategoryConfig {
  id: AssetCategoryId;
  name: string;
  shortName: string;
  badgeClass: string;
  supportsRent: boolean;
  verifierExample: string;
  attributeFields: { key: string; label: string; placeholder: string }[];
}

export const ASSET_CATEGORIES: CategoryConfig[] = [
  {
    id: 0,
    name: "Bất động sản",
    shortName: "BĐS",
    badgeClass: "badge-info",
    supportsRent: true,
    verifierExample: "Văn phòng Đăng ký Đất đai",
    attributeFields: [
      { key: "Diện tích", label: "Diện tích", placeholder: "VD: 78 m²" },
      { key: "Số phòng", label: "Số phòng", placeholder: "VD: 2 phòng ngủ" },
      { key: "Pháp lý", label: "Giấy tờ pháp lý", placeholder: "VD: Sổ hồng riêng" },
    ],
  },
  {
    id: 1,
    name: "Xe cộ",
    shortName: "Xe cộ",
    badgeClass: "badge-primary",
    supportsRent: true,
    verifierExample: "Trung tâm Đăng kiểm",
    attributeFields: [
      { key: "Số ODO", label: "Số km đã đi (ODO)", placeholder: "VD: 12.400 km" },
      { key: "Năm sản xuất", label: "Năm sản xuất", placeholder: "VD: 2024" },
      { key: "Biển số / Số khung", label: "Số khung / Biển số", placeholder: "VD: 51K-888.99" },
    ],
  },
  {
    id: 2,
    name: "Điện tử",
    shortName: "Điện tử",
    badgeClass: "badge-secondary",
    supportsRent: false,
    verifierExample: "Hãng / Đại lý ủy quyền",
    attributeFields: [
      { key: "Serial", label: "IMEI / Serial Number", placeholder: "VD: C02ZN1234MD6" },
      { key: "Cấu hình", label: "Cấu hình chi tiết", placeholder: "VD: M3 Max / 64GB" },
      { key: "Bảo hành", label: "Tình trạng bảo hành", placeholder: "VD: Còn BH 18 tháng" },
    ],
  },
  {
    id: 3,
    name: "Hàng xa xỉ",
    shortName: "Xa xỉ",
    badgeClass: "badge-warning",
    supportsRent: false,
    verifierExample: "Đơn vị Giám định Chính hãng",
    attributeFields: [
      { key: "Thương hiệu", label: "Thương hiệu", placeholder: "VD: Omega / Hermès" },
      { key: "Serial", label: "Mã serial / Ref", placeholder: "VD: 88421099" },
      { key: "Phụ kiện", label: "Phụ kiện đi kèm", placeholder: "VD: Fullbox, hóa đơn" },
    ],
  },
  {
    id: 4,
    name: "Tài sản số",
    shortName: "Tài sản số",
    badgeClass: "badge-accent",
    supportsRent: true,
    verifierExample: "Tự xác thực / Nhà phát hành",
    attributeFields: [
      { key: "Định dạng", label: "Định dạng / License", placeholder: "VD: Commercial License" },
      { key: "Phiên bản", label: "Phiên bản", placeholder: "VD: v2.0" },
    ],
  },
  {
    id: 5,
    name: "Khác",
    shortName: "Khác",
    badgeClass: "badge-ghost",
    supportsRent: true,
    verifierExample: "Hội đồng Thẩm định",
    attributeFields: [
      { key: "Tình trạng", label: "Tình trạng", placeholder: "VD: Mới 99%" },
      { key: "Ghi chú", label: "Thông số nổi bật", placeholder: "VD: Chính hãng" },
    ],
  },
];

export const MODE_LABELS: Record<number, { label: string; color: string }> = {
  0: { label: "Bán (Ký quỹ)", color: "badge-primary" },
  1: { label: "Cho thuê (ERC-4907)", color: "badge-accent" },
  2: { label: "Đấu giá Onchain", color: "badge-warning" },
};

export const ESCROW_STATUS_LABELS: Record<number, { label: string; color: string }> = {
  0: { label: "Đang mở", color: "badge-info" },
  1: { label: "Đã ký quỹ / Đang hiệu lực", color: "badge-warning" },
  2: { label: "Đã giao hàng", color: "badge-primary" },
  3: { label: "Hoàn tất", color: "badge-success" },
  4: { label: "Đang tranh chấp", color: "badge-error" },
  5: { label: "Đã hoàn tiền", color: "badge-ghost" },
  6: { label: "Đã hủy", color: "badge-ghost" },
  7: { label: "Chờ kiểm tra trả đồ", color: "badge-info" },
};

export const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";

export function isZeroAddress(addr?: string | null): boolean {
  return !addr || addr.toLowerCase() === ZERO_ADDRESS;
}

export function getCurrencySymbol(paymentToken?: string | null): "ETH" | "VUSDC" {
  return isZeroAddress(paymentToken) ? "ETH" : "VUSDC";
}

export const ATTESTATION_TYPE_LABELS: Record<number, { label: string; badge: string }> = {
  0: { label: "Xác minh Quyền sở hữu", badge: "badge-success" },
  1: { label: "Xác minh Chính hãng", badge: "badge-success" },
  2: { label: "Kiểm định Kỹ thuật", badge: "badge-info" },
  3: { label: "Nhật ký Bảo trì", badge: "badge-ghost" },
  4: { label: "Đánh giá Giao dịch", badge: "badge-warning" },
};

export const BADGE_LABELS: Record<number, { title: string; subtitle: string; color: string }> = {
  0: {
    title: "Thành viên Đã giao dịch",
    subtitle: "Hoàn tất giao dịch ký quỹ hợp lệ",
    color: "from-sky-500 to-indigo-600",
  },
  1: {
    title: "Người bán Uy tín",
    subtitle: "Giao dịch thành công qua Smart Escrow",
    color: "from-emerald-500 to-teal-600",
  },
  2: {
    title: "Đã tham gia trọng tài",
    subtitle: "Đã mở phiếu trong một vụ tranh chấp đủ quorum",
    color: "from-amber-500 to-orange-600",
  },
};

export interface AssetMetadata {
  name: string;
  description: string;
  image: string;
  location?: string;
  attributes?: Record<string, string>;
}

export function resolveAssetUri(uri: string): string {
  if (!uri) return "/demo/electronics.svg";
  if (uri.startsWith("ipfs://")) {
    const cid = uri.replace("ipfs://", "");
    const gw = process.env.NEXT_PUBLIC_GATEWAY_URL || "gateway.pinata.cloud";
    return `https://${gw}/ipfs/${cid}`;
  }
  return uri;
}

const metadataCache = new Map<string, AssetMetadata>();

export async function fetchAssetMetadata(uri: string): Promise<AssetMetadata> {
  if (!uri) {
    return { name: "Tài sản chưa có tên", description: "", image: "/demo/electronics.svg" };
  }
  const cached = metadataCache.get(uri);
  if (cached) return cached;

  try {
    let parsed: AssetMetadata;
    if (uri.startsWith("data:application/json;utf8,")) {
      const jsonStr = decodeURIComponent(uri.slice("data:application/json;utf8,".length));
      parsed = JSON.parse(jsonStr);
    } else if (uri.startsWith("data:application/json;base64,")) {
      const jsonStr = atob(uri.slice("data:application/json;base64,".length));
      parsed = JSON.parse(jsonStr);
    } else {
      const resolved = resolveAssetUri(uri);
      const res = await fetch(resolved);
      if (!res.ok) throw new Error("Failed to fetch metadata");
      parsed = await res.json();
    }
    metadataCache.set(uri, parsed);
    return parsed;
  } catch {
    return {
      name: "Tài sản Onchain",
      description: "Không thể tải metadata từ URI.",
      image: "/demo/electronics.svg",
    };
  }
}

export async function sha256Hex(file: File, salt?: string): Promise<`0x${string}`> {
  const buf = await file.arrayBuffer();
  let inputBytes: Uint8Array;
  if (salt && salt.trim().length > 0) {
    const saltBytes = new TextEncoder().encode(`::VERIASSET_SALT::${salt.trim()}`);
    inputBytes = new Uint8Array(buf.byteLength + saltBytes.byteLength);
    inputBytes.set(new Uint8Array(buf), 0);
    inputBytes.set(saltBytes, buf.byteLength);
  } else {
    inputBytes = new Uint8Array(buf);
  }
  const digest = await crypto.subtle.digest("SHA-256", inputBytes);
  const bytes = new Uint8Array(digest);
  const hex = Array.from(bytes)
    .map(b => b.toString(16).padStart(2, "0"))
    .join("");
  return `0x${hex}`;
}

export function formatTimeRemaining(deadlineSeconds: number, nowSeconds = Math.floor(Date.now() / 1000)): string {
  const diff = deadlineSeconds - nowSeconds;
  if (diff <= 0) return "Đã hết hạn";
  const days = Math.floor(diff / 86400);
  const hours = Math.floor((diff % 86400) / 3600);
  const mins = Math.floor((diff % 3600) / 60);
  if (days > 0) return `${days} ngày ${hours} giờ`;
  if (hours > 0) return `${hours} giờ ${mins} phút`;
  return `${mins} phút`;
}
