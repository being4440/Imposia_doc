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
import type { InspectionLimits, PdfApiErrorPayload } from '../../src/types/document';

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

export function createPdfRouter(customLimits?: InspectionLimits) {
  const router = express.Router();
  const resolveLimits = () => customLimits ?? getConfiguredLimits();
  const initialLimits = resolveLimits();

  const upload = multer({
    storage,
    limits: {
      fileSize: initialLimits.max_file_size_bytes,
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

  router.get('/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      limits: resolveLimits(),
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
    const activeLimits = resolveLimits();

    try {
      if (uploadedFile.size > activeLimits.max_file_size_bytes) {
        throw new PdfInspectionError(
          413,
          'FILE_TOO_LARGE',
          `This file exceeds the ${activeLimits.max_file_size_mb} MB upload limit.`
        );
      }
      const buffer = await fs.readFile(uploadedFile.path);
      const inspection = await inspectPdfBuffer(new Uint8Array(buffer), safeOriginalName, {
        limits: activeLimits,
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
        const activeLimits = resolveLimits();
        sendApiError(res, 413, {
          code: 'FILE_TOO_LARGE',
          message: `File is too large. Maximum allowed size is ${activeLimits.max_file_size_mb} MB.`,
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

  return router;
}

export default createPdfRouter();
