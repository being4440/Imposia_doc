import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import {
  PdfInspectionError,
  getConfiguredLimits,
  inspectPdfBuffer,
} from '../pdfInspector';
import type { PdfApiErrorPayload } from '../../src/types/document';

const router = express.Router();
const limits = getConfiguredLimits();
const TEMP_UPLOAD_DIR = path.join(os.tmpdir(), 'imposia-doc-uploads');

const storage = multer.diskStorage({
  destination: async (_req, _file, cb) => {
    try {
      await fs.mkdir(TEMP_UPLOAD_DIR, { recursive: true });
      cb(null, TEMP_UPLOAD_DIR);
    } catch (err) {
      cb(err as Error, TEMP_UPLOAD_DIR);
    }
  },
  filename: (_req, _file, cb) => {
    const id = crypto.randomUUID();
    cb(null, `upload-${id}.pdf`);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: limits.max_file_size_bytes,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    const isPdfMime =
      file.mimetype === 'application/pdf' ||
      file.mimetype === 'application/x-pdf' ||
      file.mimetype === 'application/octet-stream';
    const hasPdfExt = path.extname(file.originalname || '').toLowerCase() === '.pdf';

    if (!hasPdfExt && !isPdfMime) {
      cb(
        new PdfInspectionError(
          400,
          'INVALID_FILE_TYPE',
          'Only PDF (.pdf) files are supported.'
        )
      );
      return;
    }
    cb(null, true);
  },
});

async function safeRemoveTempFile(filePath: string | undefined) {
  if (!filePath) return;
  const resolvedBase = path.resolve(TEMP_UPLOAD_DIR);
  const resolvedTarget = path.resolve(filePath);
  if (!resolvedTarget.startsWith(resolvedBase + path.sep)) return;
  await fs.unlink(resolvedTarget).catch(() => undefined);
}

function sendApiError(
  res: Response,
  status: number,
  payload: PdfApiErrorPayload
) {
  res.status(status).json(payload);
}

router.get('/health', (_req: Request, res: Response) => {
  res.json({
    status: 'ok',
    limits: getConfiguredLimits(),
  });
});

async function handleUploadAndInspect(req: Request, res: Response) {
  const uploadedFile = req.file;
  if (!uploadedFile) {
    sendApiError(res, 400, {
      code: 'EMPTY_FILE',
      message: 'No PDF file was provided in the request.',
    });
    return;
  }

  const safeOriginalName = path.basename(uploadedFile.originalname || 'document.pdf');
  const password =
    typeof req.body?.password === 'string' && req.body.password.length > 0
      ? req.body.password
      : undefined;

  try {
    const buffer = await fs.readFile(uploadedFile.path);
    const inspection = await inspectPdfBuffer(new Uint8Array(buffer), safeOriginalName, {
      password,
      limits: getConfiguredLimits(),
    });
    res.json(inspection);
  } catch (err) {
    if (err instanceof PdfInspectionError) {
      sendApiError(res, err.statusCode, {
        code: err.code,
        message: err.message,
        detail: err.detail,
      });
      return;
    }
    sendApiError(res, 500, {
      code: 'INSPECTION_FAILED',
      message: 'An unexpected error occurred while analyzing your PDF.',
    });
  } finally {
    await safeRemoveTempFile(uploadedFile.path);
  }
}

router.post('/upload', upload.single('file'), handleUploadAndInspect);
router.post('/inspect', upload.single('file'), handleUploadAndInspect);

// Multer & validation error handler
router.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      sendApiError(res, 413, {
        code: 'FILE_TOO_LARGE',
        message: `File is too large. Maximum allowed size is ${limits.max_file_size_mb} MB.`,
      });
      return;
    }
    sendApiError(res, 400, {
      code: 'INVALID_FILE_TYPE',
      message: err.message,
    });
    return;
  }
  if (err instanceof PdfInspectionError) {
    sendApiError(res, err.statusCode, {
      code: err.code,
      message: err.message,
      detail: err.detail,
    });
    return;
  }
  next(err);
});

export default router;
