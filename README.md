# VeriAsset — Nền tảng Hộ chiếu Tài sản số & Chợ Ký quỹ Onchain

**VeriAsset** là hệ thống thương mại điện tử và cho thuê tài sản phi tập trung đa danh mục trên Ethereum / Base Layer 2. Mỗi tài sản (bất động sản, xe cộ, thiết bị điện tử, hàng xa xỉ, tài sản số) được cấp **Hộ chiếu NFT**, xác thực nguồn gốc bởi tổ chức thẩm định, bảo vệ thanh toán qua **Smart Escrow**, và giải quyết tranh chấp bằng tòa trọng tài phi tập trung **Commit–Reveal**.

---

## 1. Kiến trúc & Công nghệ cốt lõi

### Smart Contracts (`packages/hardhat/contracts`) — Solidity `0.8.17`
1. **`AssetPassportNFT.sol`** (`ERC-721` + `ERC-4907` + `ERC-2981` + `AccessControl` + `Pausable`):
   - Cấp Hộ chiếu NFT đa danh mục (`RealEstate`, `Vehicle`, `Electronics`, `Luxury`, `Digital`, `Other`).
   - Lưu mã băm **SHA-256** hồ sơ pháp lý (`verifyDocumentHash` — Proof of Existence) giúp kiểm chứng tính toàn vẹn mà không làm lộ giấy tờ gốc.
   - Hỗ trợ **ERC-4907 (Rentable NFT)** tách biệt quyền sở hữu (`owner`) và quyền sử dụng có thời hạn (`userOf` tự động hết hạn theo `block.timestamp`).
   - Hỗ trợ **ERC-2981** tự động chia tiền bản quyền cho người tạo gốc khi bán lại trên thị trường thứ cấp.
2. **`AssetAttestationRegistry.sol`**:
   - Hệ thống chứng nhận nguồn gốc (Attestation) phân quyền theo từng danh mục (`Văn phòng Đăng ký Đất đai`, `Trung tâm Đăng kiểm`, `Trung tâm Giám định Chính hãng`).
   - Chỉ cho phép người mua đã hoàn tất giao dịch ký quỹ gửi đánh giá thật (`recordReview`), chống review ảo.
3. **`ReputationSBT.sol`** (`ERC-5192 Soulbound Token`):
   - Huy hiệu uy tín không thể chuyển nhượng (`TrustedSeller`, `VerifiedParticipant`, `TopArbitrator`), tự động cấp khi hoàn tất giao dịch hợp lệ.
4. **`DisputeResolution.sol`** (`Commit–Reveal Voting`):
   - Tòa trọng tài phi tập trung: trọng tài gửi phiếu mã hóa `keccak256(buyerShareBps, salt, arbiter)` ở pha Commit, sau đó mở phiếu ở pha Reveal để phân chia tiền ký quỹ công tâm.
5. **`AssetMarketplaceEscrow.sol`** (`ReentrancyGuard` + `Pausable` + `Pull-Payment`):
   - Hỗ trợ 3 hình thức giao dịch: **Bán qua Ký quỹ (Sale Escrow)**, **Cho thuê (ERC-4907 + Deposit)**, và **Đấu giá (English Auction)**.
   - Áp dụng mẫu **Pull-Payment (`pendingWithdrawals` + `withdraw()`)** chống tấn công Reentrancy và lỗi gửi ETH.

### Frontend (`packages/nextjs`)
- **Next.js 14 (App Router)**, **React 18**, **TypeScript**, **Tailwind CSS + DaisyUI**.
- **Wagmi v2**, **Viem v2**, **RainbowKit v2**.
- **Lưu trữ linh hoạt (`/api/upload`)**: tự động upload lên **IPFS (Pinata)** nếu có `PINATA_JWT`, hoặc lưu cục bộ tại `public/uploads/` khi chạy demo local mà không cần API key bên ngoài.

---

## 2. Cơ sở thực tiễn tham khảo
- **Hộ chiếu sản phẩm số (DPP):** *Aura Blockchain Consortium* (LVMH, Prada, Cartier), *De Beers Tracr*, *BMW & VeChain VerifyCar*.
- **Ký quỹ & NFT Bất động sản:** *Propy* (giao dịch BĐS đầu tiên tại South Burlington, Vermont).
- **Cho thuê không lưu ký:** Chuẩn chính thức Ethereum *ERC-4907 (Double Protocol)*.
- **Xác thực onchain & SBT:** *Coinbase Verifications (EAS on Base)*, *Binance Account Bound (BAB)*.
- **Trọng tài phi tập trung:** *Kleros* (phán quyết tranh chấp thuê nhà được tòa án Jalisco, Mexico công nhận).

---

## 3. Hướng dẫn cài đặt và chạy Local

### Yêu cầu môi trường
- **Node.js** `>= 18.17` (khuyến nghị Node 20 LTS; nếu dùng Node mới hơn vẫn chạy bình thường)
- **Yarn** `3.2.3` (đã tích hợp sẵn trong `.yarn/releases/`)

### Các bước chạy (3 Terminal)

1. **Cài đặt thư viện (chạy 1 lần tại thư mục gốc):**
   ```bash
   yarn install
   ```

2. **Terminal 1 — Khởi chạy mạng Blockchain Local (Hardhat Node):**
   ```bash
   yarn chain
   ```

3. **Terminal 2 — Deploy Smart Contracts & tạo dữ liệu mẫu:**
   ```bash
   yarn deploy
   ```
   > Lệnh này tự động deploy 5 hợp đồng, phân quyền Verifier/Arbiter cho các ví thử nghiệm (`#0`, `#1`, `#2`), seed sẵn 4 tài sản đa danh mục (Cho thuê ERC-4907, Bán ký quỹ, Đấu giá, Chờ thẩm định) và sinh ABI cho Frontend.

4. **Terminal 3 — Khởi chạy giao diện Web (Next.js):**
   ```bash
   yarn start
   ```
   Truy cập: **http://localhost:3000**

### Kiểm thử Smart Contracts
```bash
yarn test
yarn workspace @se-2/hardhat hardhat coverage --network hardhat
```

---

## 4. Kịch bản Demo nhanh

1. **Khám phá & Mua/Thuê:** Vào `Chợ tài sản` → dùng nút **Faucet** / **Burner Wallet** (hoặc chuyển sang Account `#3` trong MetaMask) để thử thuê Căn hộ ERC-4907, đặt giá Đấu giá Đồng hồ, hoặc mua Xe VF 8 qua Smart Escrow.
2. **Kiểm chứng tài liệu (SHA-256):** Vào trang chi tiết bất kỳ tài sản nào → tab **Kiểm chứng tài liệu (SHA-256)** để kiểm tra tính toàn vẹn file.
3. **Thẩm định nguồn gốc:** Chuyển sang ví Account `#0`, `#1` hoặc `#2` → vào `Xác thực & Trọng tài` → xác thực tài sản #4 (MacBook Pro).
4. **Rút tiền & Huy hiệu SBT:** Sau khi xác nhận nhận hàng ở Escrow, vào `Tài khoản` để rút ETH từ **Pull-Payment** và xem **Soulbound Token (ERC-5192)** tự động cấp.
5. **Tranh chấp Trọng tài:** Mở tranh chấp trong một đơn Escrow đang khóa tiền → vào `Xác thực & Trọng tài` → tab **Tòa Trọng tài** → dùng 2 ví (`#0` và `#1`) lần lượt **Commit** → **Advance to Reveal** → **Reveal** → **Chốt phán quyết**.
