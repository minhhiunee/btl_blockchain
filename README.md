# VeriAsset — Hộ chiếu Tài sản số & Chợ Ký quỹ Onchain

**VeriAsset** là ứng dụng giao dịch và cho thuê tài sản đa danh mục trên nền tảng Ethereum/EVM. Mỗi tài sản được cấp **Hộ chiếu NFT**, gắn hồ sơ SHA-256, xác thực bởi đơn vị thẩm định và giao dịch qua **Smart Escrow**. Hệ thống hỗ trợ thanh toán ETH/VUSDC, thuê tài sản, đấu giá và giải quyết tranh chấp bằng **Commit–Reveal**.

## 1. Kiến trúc và công nghệ

### Smart contracts — Solidity 0.8.17

Mã nguồn nằm trong `packages/hardhat/contracts`.

| Hợp đồng | Chức năng |
|---|---|
| `AssetPassportNFT.sol` | Hộ chiếu ERC-721 cho bất động sản, xe, điện tử, hàng xa xỉ, tài sản số và các tài sản khác; quyền sử dụng có thời hạn ERC-4907; bản quyền bán lại ERC-2981; phân quyền và phân trang |
| `AssetAttestationRegistry.sol` | Xác thực theo danh mục, chứng nhận quyền sở hữu/chính hãng/kiểm định, nhật ký bảo trì và đánh giá sau giao dịch |
| `ReputationSBT.sol` | Huy hiệu ERC-5192 không chuyển nhượng: người mua đã giao dịch, người bán và người tham gia trọng tài |
| `DisputeResolution.sol` | Trọng tài đặt cọc, bỏ phiếu Commit–Reveal, phán quyết trung vị, quorum và xử lý tranh chấp quá hạn |
| `AssetMarketplaceEscrow.sol` | Bán qua ký quỹ ETH/ERC-20, cho thuê, đấu giá, hoàn tiền, phí giao thức, royalty và rút tiền/NFT |
| `MockUSDC.sol` | Token VUSDC ERC-20 với 18 chữ số thập phân và faucet phục vụ demo |

**Hồ sơ và xác thực tài sản**

- Băm SHA-256 ngay trên trình duyệt, hỗ trợ salt; chỉ hash được ghi onchain. Trang cấp hộ chiếu bắt buộc chọn tệp hồ sơ hợp lệ (khác `0x00...`) và chủ sở hữu có thể cập nhật lại `documentHash` trực tiếp trên trang chi tiết tài sản.
- Chứng nhận sở hữu, chính hãng và kiểm định phải có hash khác `0`, khớp hồ sơ hiện tại. Thay đổi hash tài liệu làm chứng nhận cũ không còn khớp.
- Chứng nhận quyền sở hữu được đối chiếu với `beneficialOwnerOf`, xác định đúng chủ tài sản kể cả khi NFT đang ký quỹ. Chuyển chủ làm chứng nhận sở hữu của chủ cũ hết hiệu lực.
- Nhật ký bảo trì được lưu riêng và không làm tài sản trở thành đã xác thực. Chứng nhận có thể được thu hồi bởi người cấp hoặc quản trị viên.
- Đánh giá giao dịch được gửi bởi người mua sau khi escrow hoàn tất.

**Giao dịch và thanh toán**

- Bán và đấu giá nhận thời hạn 1–90 ngày. Form kiểm tra giá/thời hạn trước khi mint và lấy tokenId từ sự kiện `AssetMinted` trong biên nhận đúng contract.
- Mua bán dùng ETH hoặc VUSDC; người mua khóa tiền, người bán xác nhận giao, người mua xác nhận nhận hàng để giải ngân.
- Người bán không thể đánh dấu giao hàng sau hạn; các bên cũng không thể mở tranh chấp sau khi cửa sổ kiểm tra (`Delivered` / `CheckoutRequested`) đã hết hạn. Người mua có thể yêu cầu hoàn tiền nếu người bán quá hạn giao.
- Cho thuê dùng ERC-4907, tách chủ sở hữu và người sử dụng. Quy trình trả tài sản gồm yêu cầu trả và cửa sổ kiểm tra 24 giờ.
- Đấu giá English Auction có bước tăng tối thiểu 5% và gia hạn 10 phút khi có giá mới sát hạn.
- Phí giao thức mặc định 0,5%; xử lý royalty ERC-2981 khi thanh toán. Tiền được ghi nhận để rút bằng `withdraw`/`withdrawToken`; có `claimNFT` khi cần nhận NFT riêng.
- Ngưỡng cấp huy hiệu được cấu hình theo từng đồng tiền; dữ liệu demo dùng `0.05 ETH` hoặc `100 VUSDC`.

**Trọng tài Commit–Reveal**

- Trọng tài đặt cọc tối thiểu `0.05 ETH`; bên mua và bên bán không được bỏ phiếu trong giao dịch của mình.
- Commit và Reveal tuân theo thời hạn blockchain. Trọng tài không mở phiếu đúng hạn bị phạt mặc định `0.01 ETH` từ tiền cọc; phần tiền phạt này được chia đều cho các trọng tài đã mở phiếu hợp lệ (hoặc chuyển về quỹ `slashedTreasury` nếu không có ai mở phiếu).
- Phán quyết dùng trung vị của các phiếu hợp lệ và yêu cầu đủ quorum. Cấu hình demo yêu cầu 2 phiếu.
- Khi hết hạn mà thiếu quorum, `resolveExpiredDispute` hoàn tiền ký quỹ cho người mua và trả NFT cho người bán.
- Phiếu được lưu theo mạng, contract, ví và mã tranh chấp. Giao diện hỗ trợ tải bản sao JSON, nhập lại phần trăm/salt và khôi phục phiếu sau khi đối chiếu hash Commit onchain.
- Huy hiệu tham gia trọng tài được cấp khi mở phiếu trong một vụ việc đủ quorum.

### Frontend và API

Mã nguồn nằm trong `packages/nextjs`.

- **Next.js 14**, **React 18**, **TypeScript**, **Tailwind CSS**, **DaisyUI**.
- **Wagmi v2**, **Viem v2**, **RainbowKit v2**, hỗ trợ MetaMask, Burner Wallet và faucet local.
- Các trang: chợ tài sản, cấp hộ chiếu, chi tiết tài sản, xác thực/trọng tài, tài khoản, debug contract và block explorer.
- Dữ liệu tài sản được cập nhật định kỳ; số dư, huy hiệu và uy tín theo dõi block. Chợ có thông báo lỗi kết nối blockchain và nút thử lại.
- Các điều kiện giao dịch dùng timestamp blockchain; tài sản đang tranh chấp vẫn hiển thị trong tài khoản người bán.
- `/api/upload` nhận ảnh PNG/JPEG/WebP tối đa 5 MB, kiểm tra chữ ký tệp; lưu IPFS qua Pinata khi có `PINATA_JWT`, hoặc lưu local trong `public/uploads/`. Tệp hồ sơ được băm phía trình duyệt.
- `/api/indexer` tổng hợp sự kiện `AssetMinted`, `AssetListed`, `EscrowCompleted`, `AttestationIssued` từ mạng local.

## 2. Cơ sở tham khảo

- **Hộ chiếu sản phẩm số:** Aura Blockchain Consortium, De Beers Tracr, BMW & VeChain VerifyCar.
- **Giao dịch tài sản và ký quỹ:** Propy.
- **Cho thuê NFT:** ERC-4907 / Double Protocol.
- **Attestation và Soulbound Token:** Ethereum Attestation Service, Coinbase Verifications, Binance Account Bound.
- **Trọng tài phi tập trung:** Kleros.

## 3. Cài đặt và triển khai

### Môi trường

- Node.js **20.x**.
- Yarn **3.2.3**, có sẵn trong `.yarn/releases/`.

Cài thư viện tại thư mục gốc:

```bash
yarn install --immutable
```

Chạy lần lượt trong ba terminal:

```bash
# Terminal 1: khởi động blockchain local
yarn chain
```

```bash
# Terminal 2: deploy sạch, phân quyền, tạo dữ liệu mẫu và sinh ABI
yarn demo:deploy
```

```bash
# Terminal 3: khởi động giao diện
yarn start
```

Truy cập **http://localhost:3000**. Có thể dùng `yarn deploy` cho các lần deploy thông thường.

Script deploy tạo 6 contract, phân quyền đơn vị thẩm định, nạp cọc `0.1 ETH` cho các ví trọng tài `#0`, `#1`, `#2`, cấp `5,000 VUSDC` cho các ví demo và seed **50 tài sản đa danh mục** (định nghĩa tại `packages/hardhat/data/seedAssets.ts` kèm 50 ảnh trong `packages/nextjs/public/demo/assets/`), trong đó 4 tài sản đầu tiên giữ nguyên làm kịch bản demo chính:

| ID | Tài sản | Hình thức |
|---|---|---|
| 1 | Căn hộ Lumiere Riverside | Thuê ERC-4907 |
| 2 | VinFast VF 8 | Bán ký quỹ ETH |
| 3 | Omega Speedmaster | Đấu giá |
| 4 | MacBook Pro | Bán ký quỹ VUSDC, chờ thẩm định |

Cấu hình Pinata và kết nối ví được mô tả trong `packages/nextjs/.env.example`. Cấu hình triển khai contract nằm trong `packages/hardhat/.env.example`.

Để chạy bản production, hoàn tất deploy/sinh ABI trước khi build:

```bash
yarn next:build
yarn next:serve
```

Các lệnh triển khai contract Base Sepolia:

```bash
yarn deploy:base-sepolia
yarn verify:base-sepolia
```

## 4. Kịch bản demo

### Phân vai ví

| Ví | Vai trò |
|---|---|
| `#0` | Người bán |
| `#1`, `#2` | Trọng tài |
| `#3` | Người mua/người thuê |
| `#4` | Người đấu giá thứ hai |

### Các bước trình diễn

1. **Kiểm chứng hồ sơ:** mở tài sản #1, chọn `demo-documents/asset-1.txt` trong tab kiểm chứng, để salt trống. Thử lại bằng `asset-1-changed.txt` để quan sát kết quả không khớp. Các file `asset-1.txt` đến `asset-4.txt` khớp hash của bốn tài sản đầu tiên (`#1`–`#4`) trong bộ 50 tài sản mẫu.
2. **Thẩm định:** dùng ví `#0` hoặc `#2`, vào cổng xác thực để cấp chứng nhận cho MacBook #4.
3. **Mua ETH:** ví `#3` khóa tiền cho tài sản #2; ví `#0` xác nhận giao; ví `#3` xác nhận nhận hàng. Vào tài khoản để rút tiền, xem huy hiệu và gửi đánh giá.
4. **Mua VUSDC:** dùng faucet token, approve thanh toán rồi mua MacBook qua escrow.
5. **Cho thuê:** thuê tài sản #1, kiểm tra quyền sử dụng ERC-4907, yêu cầu trả và dùng ví chủ tài sản xác nhận hoàn cọc.
6. **Đấu giá:** dùng ví `#3` và `#4` đặt giá tài sản #3, chốt phiên khi đến hạn, sau đó thực hiện giao nhận qua escrow.
7. **Tranh chấp:** mở một giao dịch ký quỹ khác, gửi bằng chứng, dùng ví `#1` và `#2` lần lượt Commit → chuyển sang Reveal → Reveal → chốt phán quyết. Có thể tải và khôi phục bản sao phiếu JSON trên cổng trọng tài.

### Điều khiển thời gian và chạy lại

```bash
# Tăng thời gian blockchain local thêm 86.401 giây
yarn demo:advance
```

Tăng ba ngày trong PowerShell để kết thúc phiên đấu giá mẫu:

```powershell
$env:DEMO_SECONDS = '259201'
yarn demo:advance
Remove-Item Env:DEMO_SECONDS
```

Giao diện cập nhật theo block timestamp; đợi vài giây sau khi tua thời gian. Để chạy lại từ đầu, dừng và khởi động lại node local, chạy `yarn demo:deploy`, rồi reset lịch sử giao dịch của ví nếu ví còn nhớ nonce cũ. Sau thay đổi contract, deploy lại để cập nhật ABI trước khi chạy giao diện hoặc build.

## 5. Kiểm thử và kiểm tra triển khai

```bash
yarn test
yarn next:check-types
yarn next:lint --max-warnings=0
yarn hardhat:lint --max-warnings=0
yarn security:check
yarn workspace @se-2/hardhat hardhat coverage --network hardhat
```

- **27 test contract** bao gồm bán ETH/VUSDC, royalty, hoàn tiền, thuê, đấu giá, trọng tài (chia tiền phạt slash cho trọng tài mở phiếu), xác thực hồ sơ, thay đổi chủ, Soulbound Token và các tình huống quá hạn (bao gồm chặn mở tranh chấp sau cửa sổ kiểm tra).
- Test bất biến thực hiện **150 lượt thử** (**116 giao dịch thành công**), kiểm tra cân đối ETH/VUSDC sau từng lượt, phân biệt lỗi nghiệp vụ dự kiến và thống kê giao dịch thành công.
- `security:check` đo kích thước runtime bytecode theo EIP-170. Sáu contract đáp ứng mức 24.576 byte; marketplace có kích thước **23.138 byte (94,1%)** trong cấu hình kiểm tra.
- Các bước kiểm tra frontend gồm TypeScript, lint và production build; kiểm tra HTTP bao gồm các trang, indexer và từ chối HTML giả ảnh.
- CI trên GitHub dùng Node 20 (`actions/checkout@v4`, `actions/setup-node@v4`), cài dependency theo lockfile, deploy mạng Hardhat tạm với `--write true` để sinh ABI, chạy test contract, lint và kiểm tra TypeScript.
- Log kiểm tra nằm trong `verification-logs/`.
