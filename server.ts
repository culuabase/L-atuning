import { GoogleGenAI } from '@google/genai';
import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

interface IncomingNote {
  id: string;
  startTime: number;
  endTime: number;
  originalMidi: number;
  targetMidi: number;
  vibratoDepthCents: number;
  isUnvoiced: boolean;
}

const AI_TUNE_SCHEMA = {
  type: 'object',
  properties: {
    detectedKeyRoot: {
      type: 'integer',
      description: 'Key root 0=C, 1=C#, ..., 11=B',
    },
    detectedScaleType: {
      type: 'string',
      enum: [
        'major',
        'minor',
        'harmonic_minor',
        'pentatonic_major',
        'pentatonic_minor',
        'dorian',
        'mixolydian',
        'chromatic',
      ],
    },
    confidence: {
      type: 'string',
      description: 'Short confidence text in Vietnamese, e.g. "Độ tin cậy cao (92%)"',
    },
    overallSummary: {
      type: 'string',
      description: 'Concise Vietnamese producer assessment of intonation, phrasing, and recommended vocal tuning strategy.',
    },
    styleTag: {
      type: 'string',
      description: 'Short style label in Vietnamese',
    },
    recommendedMacros: {
      type: 'object',
      properties: {
        correctionAmount: { type: 'number' },
        driftSmooth: { type: 'number' },
        transitionSpeedMs: { type: 'number' },
        vibratoKeep: { type: 'number' },
        humanize: { type: 'number' },
        formantLock: { type: 'boolean' },
      },
      required: [
        'correctionAmount',
        'driftSmooth',
        'transitionSpeedMs',
        'vibratoKeep',
        'humanize',
        'formantLock',
      ],
    },
    notes: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          recommendedTargetMidi: { type: 'number' },
          recommendedVibratoScale: { type: 'number' },
          recommendedDriftFlatten: { type: 'number' },
          recommendedFormantShift: { type: 'number' },
          reason: {
            type: 'string',
            description: 'Short 6-14 word Vietnamese explanation for this note adjustment',
          },
        },
        required: [
          'id',
          'recommendedTargetMidi',
          'recommendedVibratoScale',
          'recommendedDriftFlatten',
          'recommendedFormantShift',
          'reason',
        ],
      },
    },
  },
  required: [
    'detectedKeyRoot',
    'detectedScaleType',
    'confidence',
    'overallSummary',
    'styleTag',
    'recommendedMacros',
    'notes',
  ],
};

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.post('/api/ai-tune', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(503).json({
          error:
            'Chưa cấu hình GEMINI_API_KEY trên server. Vui lòng thiết lập khóa trong bảng Settings > Secrets.',
        });
      }

      const {
        notes,
        currentScale,
        bpm,
        style,
        producerInstructions,
      }: {
        notes: IncomingNote[];
        currentScale?: { root: number; type: string };
        bpm?: number;
        style?: string;
        producerInstructions?: string;
      } = req.body ?? {};

      if (!Array.isArray(notes) || notes.length === 0) {
        return res.status(400).json({ error: 'Không có dữ liệu nốt vocal để phân tích.' });
      }

      const pitched = notes.filter((n) => !n.isUnvoiced).slice(0, 64);
      if (pitched.length === 0) {
        return res.status(400).json({ error: 'Chưa phát hiện nốt hữu thanh nào trong bản thu.' });
      }

      const compactNotes = pitched.map((n) => ({
        id: n.id,
        startSec: Number(n.startTime.toFixed(2)),
        durSec: Number((n.endTime - n.startTime).toFixed(2)),
        originalMidi: Number(n.originalMidi.toFixed(2)),
        centsFromNearest: Math.round((n.originalMidi - Math.round(n.originalMidi)) * 100),
        vibratoCents: Math.round(n.vibratoDepthCents),
      }));

      const prompt = [
        `Hãy đóng vai Vocal Mixing & Tuning Producer chuyên nghiệp sử dụng LửaTuning (phong cách Vovious/Melodyne 5) trong Cubase.`,
        `Phong cách mục tiêu: ${style || 'Pop thương mại hiện đại'}.`,
        `BPM: ${bpm || 108}.`,
        `Tông/thang âm hiện tại của người dùng: root=${currentScale?.root ?? 0}, type=${currentScale?.type ?? 'major'}.`,
        producerInstructions ? `Yêu cầu thêm từ producer: "${producerInstructions}".` : '',
        `Dữ liệu các nốt vocal đã dò từ Audio Engine (YIN):`,
        JSON.stringify(compactNotes),
        ``,
        `Nhiệm vụ:`,
        `1. Xác định giọng/thang âm phù hợp nhất (detectedKeyRoot 0=C..11=B, detectedScaleType).`,
        `2. Đề xuất thông số macro tối ưu (correctionAmount 0-100, driftSmooth 0-100, transitionSpeedMs 4-180, vibratoKeep 0-100, humanize 0-100, formantLock true/false).`,
        `3. Với MỖI nốt trong danh sách (giữ nguyên chính xác "id"), đề xuất:`,
        `   - recommendedTargetMidi (cao độ mục tiêu, thường là nốt trong thang âm gần nhất, giữ lệch nhẹ 0.03-0.12 nếu cần tự nhiên, hoặc khóa chặt 0 nếu Trap/Hard Tune)`,
        `   - recommendedVibratoScale (0.0 đến 1.3; giữ vibrato tự nhiên cho Pop/Ballad/R&B, giảm xuống 0.1-0.3 cho Trap)`,
        `   - recommendedDriftFlatten (0.0 đến 1.0)`,
        `   - recommendedFormantShift (-1.5 đến +1.5, đa phần giữ 0 trừ khi producer yêu cầu đổi màu giọng)`,
        `   - reason (giải thích ngắn gọn bằng tiếng Việt tự nhiên, chuyên môn phòng thu).`,
      ]
        .filter(Boolean)
        .join('\n');

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: prompt,
        system_instruction:
          'Bạn là chuyên gia vocal tuning & mix vocal phòng thu hàng đầu. Luôn trả về JSON chính xác theo schema đã yêu cầu, viết toàn bộ nội dung chữ bằng tiếng Việt chuyên nghiệp và súc tích.',
        generation_config: {
          thinking_level: 'low',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: AI_TUNE_SCHEMA,
        },
        store: false,
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        return res.status(502).json({
          error: 'AI không trả về dữ liệu hợp lệ. Vui lòng thử lại.',
        });
      }

      const parsed = JSON.parse(rawText);
      return res.json(parsed);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Lỗi không xác định khi gọi AI Tuning.';
      console.error('[/api/ai-tune error]', message);

      if (message.includes('API_KEY_INVALID') || message.includes('PERMISSION_DENIED') || message.includes('403')) {
        return res.status(403).json({
          error: 'Khóa GEMINI_API_KEY không hợp lệ hoặc bị từ chối. Vui lòng kiểm tra Settings > Secrets.',
        });
      }
      if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
        return res.status(429).json({
          error: 'Đã chạm giới hạn hạn mức Gemini API (429). Vui lòng thử lại sau ít phút.',
        });
      }
      return res.status(500).json({ error: `Lỗi phân tích AI: ${message}` });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`LửaTuning server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
