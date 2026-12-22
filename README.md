# LửaTuning

Phần mềm chỉnh sửa cao độ vocal thế hệ mới lấy cảm hứng từ **Vovious** và **Melodyne**, tích hợp **Audio Engine TD-PSOLA/Formant**, **AI Tuning**, và kiến trúc **VST3 + ARA 2** dành cho **Cubase**.

- **Phiên bản hiện tại:** Xem file [`VERSION`](./VERSION)
- **Tài liệu bàn giao cho tài khoản / AI khác:** Đọc [`HANDOFF.md`](./HANDOFF.md) để tiếp tục phát triển ngay từ commit mới nhất mà không phải làm lại từ đầu.

## Tính năng chính
- **Giao diện Vovious-style**: Canvas piano-roll độ phân giải cao với thanh công cụ nổi ở giữa đáy, thanh chỉnh nhanh trên khối nốt (Formant, Gain, Timing, Vibrato, Luyến), làn riêng cho âm gió/hơi thở (`Sibilance Lane`), và đồng hồ lệch cents trực tiếp.
- **Audio Engine thực tế trên trình duyệt**: Bộ dò cao độ YIN nội suy parabol + bộ dịch cao độ TD-PSOLA giữ nguyên độ dài, bù màu giọng và tách âm gió.
- **AI Tuning tự động**: Gọi API phía server (`/api/ai-tune`) để phân tích từng nốt, đề xuất giọng/thang âm và áp dụng trực tiếp.
- **Tự động tăng phiên bản**:
  - Mỗi lần xuất file **WAV** hoặc tải bộ nguồn **VST3 + ARA 2 (.zip)** đều tự tăng số build (`LuaTuning-v1.1.0-b001...`).
  - Lệnh `npm run bump` (hoặc GitHub Actions `auto-version.yml`) tự tăng số phiên bản `VERSION`, `package.json`, `src/config/version.json`, `vst3-ara2/CMakeLists.txt`, `VocalPresetConfig.h`, và `HANDOFF.md`.
- **Build VST3/ARA 2 cho Cubase bằng GitHub Actions**: Workflow `.github/workflows/build-vst3.yml` tự động biên dịch `LuaTuning.vst3` cho cả **Windows** và **macOS**.

## Chạy cục bộ
```bash
npm install
npm run dev
```

## Tự tăng phiên bản
```bash
node scripts/bump-version.mjs patch   # 1.1.0 -> 1.1.1
node scripts/bump-version.mjs minor   # 1.1.0 -> 1.2.0
node scripts/bump-version.mjs major   # 1.1.0 -> 2.0.0
```
