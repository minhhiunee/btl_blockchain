# VeriAsset — Nền tảng Hộ chiếu Tài sản số & Chợ Ký quỹ Onchain

**VeriAsset** là hệ thống thương mại điện tử và cho thuê tài sản phi tập trung đa danh mục trên Ethereum / Base Layer 2. Mỗi tài sản (bất động sản, xe cộ, thiết bị điện tử, hàng xa xỉ, tài sản số) được cấp **Hộ chiếu NFT**, xác thực nguồn gốc bởi tổ chức thẩm định, bảo vệ thanh toán qua **Smart Escrow**, và giải quyết tranh chấp bằng tòa trọng tài phi tập trung **Commit–Reveal**.

---

## 1. Kiến trúc & Công nghệ cốt lõi

### Smart Contracts (`packages/hardhat/contracts`) — Solidity `0.8.17`
1. **`AssetPassportNFT.sol`** (`ERC-721` + `ERC-4907` + `ERC-2981` + `AccessControl` + `Pausable`):
   - Cấp Hộ chiếu NFT đa danh mục (`RealEstate`, `Vehicle`, `Electronics`, `Luxury`, `Digital`, `Other`).
   - Lưu mã băm **Salted SHA-256** hồ sơ pháp lý (`verifyDocumentHash` — Proof of Existence) giúp kiểm chứng tính toàn vẹn mà không tải file gốc lên server.
   - Hỗ trợ **ERC-4907 (Rentable NFT)** tách biệt quyền sở hữu (`beneficialOwnerOf`) và quyền sử dụng có thời hạn (`userOf`), đồng thời hỗ trợ phân trang `getAssetsPaginated`.
   - Hỗ trợ **ERC-2981** tự động chia tiền bản quyền cho người tạo gốc khi bán lại trên thị trường thứ cấp.
2. **`AssetAttestationRegistry.sol`**:
   - Hệ thống chứng nhận nguồn gốc (Attestation) phân quyền theo từng danh mục và gắn chặt với `documentHash` hiện hành của tài sản (`isAssetVerified`).
   - Chỉ cho phép người mua đã hoàn tất giao dịch ký quỹ gửi đánh giá thật (`recordReview`), chống review ảo.
3. **`ReputationSBT.sol`** (`ERC-5192 Soulbound Token`):
   - Huy hiệu uy tín không thể chuyển nhượng (`TrustedSeller`, `VerifiedParticipant`, `TopArbitrator`), khóa cả `approve` và `setApprovalForAll`, chỉ cấp cho giao dịch đạt ngưỡng giá trị tối thiểu (`0.05 ETH`) để chống wash-trading.
4. **`DisputeResolution.sol`** (`Staked Commit–Reveal Voting` + `Median Ruling`):
   - Trọng tài phải đặt cọc ETH (`stakeAsArbiter`, tối thiểu `0.05 ETH`), bị cắt cọc (`0.01 ETH` slash) nếu bỏ phiếu sai lệch quá ngưỡng hoặc bỏ phiếu quá hạn; chặn xung đột lợi ích (`PartyCannotArbitrate`).
   - Tính phán quyết bằng **Trung vị (Median)** chống thao túng ngoại lai, có cơ chế `resolveExpiredDispute` thoát deadlock nếu thiếu trọng tài, và tự động cấp huy hiệu `TopArbitrator`.
5. **`AssetMarketplaceEscrow.sol`** (`ReentrancyGuard` + `Pausable` + `Pull-Payment` + `Pull-NFT`):
   - Hỗ trợ 3 hình thức giao dịch: **Bán qua Ký quỹ ETH/VUSDC**, **Cho thuê (ERC-4907 + 2 bước trả đồ & cửa sổ kiểm tra 24h)**, và **Đấu giá English Auction (bước giá tối thiểu 5%, chống anti-sniping 10 phút)**.
   - Áp dụng **Pull-Payment (`withdraw` / `withdrawToken`)**, **Pull-NFT (`claimNFT`)**, hoàn tiền khi người bán quá hạn (`claimRefundAfterTimeout`), và chia phí giao thức (`0.5%`) + bản quyền ERC-2981 nhất quán kể cả khi xử lý tranh chấp.
6. **`MockUSDC.sol`** (`ERC-20`): Token thanh toán ổn định mô phỏng (`VUSDC`) có `faucetMint` phục vụ thử nghiệm thanh toán stablecoin trong Smart Escrow.

### Frontend & Backend APIs (`packages/nextjs`)
- **Next.js 14 (App Router)**, **React 18**, **TypeScript**, **Tailwind CSS + DaisyUI**.
- **Wagmi v2**, **Viem v2**, **RainbowKit v2**.
- **Upload ảnh an toàn (`/api/upload`)**: kiểm tra Magic Bytes (`PNG/JPEG/WebP`), chặn tuyệt đối `SVG/HTML` chống Stored XSS, giới hạn 5 MB (tự động lên **IPFS Pinata** nếu có `PINATA_JWT` hoặc lưu local `public/uploads/`). Tài liệu pháp lý không bao giờ upload lên server.
- **Event Indexer (`/api/indexer`)**: tổng hợp nhật ký sự kiện on-chain theo thời gian thực (`AssetMinted`, `AssetListed`, `EscrowCompleted`, `AttestationIssued`).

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
   > Lệnh này tự động deploy 6 hợp đồng (`MockUSDC` + 5 core contracts), phân quyền Verifier, nạp cọc Trọng tài `0.1 ETH` cho các ví thử nghiệm (`#0`, `#1`, `#2`), phát sẵn `5,000 VUSDC` cho các ví người dùng, seed 4 tài sản đa danh mục (Cho thuê ERC-4907, Bán ETH, Đấu giá, Bán VUSDC) và sinh ABI cho Frontend.

4. **Terminal 3 — Khởi chạy giao diện Web (Next.js):**
   ```bash
   yarn start
   ```
   Truy cập: **http://localhost:3000**

### Kiểm thử, Bảo mật & Triển khai Testnet (Base Sepolia)
```bash
yarn security:check
yarn test
yarn workspace @se-2/hardhat hardhat coverage --network hardhat
yarn deploy:base-sepolia
yarn verify:base-sepolia
```

---

## 4. Kịch bản Demo nhanh

1. **Khám phá & Mua/Thuê:** Vào `Chợ tài sản` → dùng nút **Faucet** / **Burner Wallet** (hoặc chuyển sang Account `#3` trong MetaMask) để thử thuê Căn hộ ERC-4907, đặt giá Đấu giá Đồng hồ, hoặc mua Xe VF 8 qua Smart Escrow.
2. **Kiểm chứng tài liệu (SHA-256):** Vào trang chi tiết bất kỳ tài sản nào → tab **Kiểm chứng tài liệu (SHA-256)** để kiểm tra tính toàn vẹn file.
3. **Thẩm định nguồn gốc:** Chuyển sang ví Account `#0`, `#1` hoặc `#2` → vào `Xác thực & Trọng tài` → xác thực tài sản #4 (MacBook Pro).
4. **Rút tiền & Huy hiệu SBT:** Sau khi xác nhận nhận hàng ở Escrow, vào `Tài khoản` để rút ETH từ **Pull-Payment** và xem **Soulbound Token (ERC-5192)** tự động cấp.
5. **Tranh chấp Trọng tài:** Mở tranh chấp trong một đơn Escrow đang khóa tiền → vào `Xác thực & Trọng tài` → tab **Tòa Trọng tài** → dùng 2 ví (`#0` và `#1`) lần lượt **Commit** → **Advance to Reveal** → **Reveal** → **Chốt phán quyết**.
