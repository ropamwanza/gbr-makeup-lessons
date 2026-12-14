const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { createClient } = require('@supabase/supabase-js');
const config = require('../config');

const useSupabaseStorage = Boolean(
  config.SUPABASE_URL && config.SUPABASE_SERVICE_ROLE_KEY
);

const supabase = useSupabaseStorage
  ? createClient(config.SUPABASE_URL, config.SUPABASE_SERVICE_ROLE_KEY)
  : null;

function sanitizeExt(originalName = '', mimeType = '') {
  const ext = path.extname(originalName).toLowerCase();
  if (['.jpg', '.jpeg', '.png', '.webp', '.pdf'].includes(ext)) return ext;
  if (mimeType === 'image/jpeg') return '.jpg';
  if (mimeType === 'image/png') return '.png';
  if (mimeType === 'image/webp') return '.webp';
  if (mimeType === 'application/pdf') return '.pdf';
  return '.bin';
}

async function savePrivateFile({ buffer, originalName, mimeType, folder }) {
  const safeFolder = folder.replace(/[^a-zA-Z0-9/_-]/g, '');
  const ext = sanitizeExt(originalName, mimeType);
  const fileName = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${ext}`;
  const relativePath = `${safeFolder}/${fileName}`;

  if (useSupabaseStorage) {
    const { error } = await supabase.storage
      .from(config.SUPABASE_STORAGE_BUCKET)
      .upload(relativePath, buffer, {
        contentType: mimeType || 'application/octet-stream',
        upsert: false,
      });
    if (error) {
      throw new Error(`Supabase Storage upload failed: ${error.message}`);
    }
    return `supabase://${relativePath}`;
  }

  const targetDir = path.join(config.UPLOAD_DIR, safeFolder);
  if (!fs.existsSync(targetDir)) {
    fs.mkdirSync(targetDir, { recursive: true });
  }
  const absPath = path.join(targetDir, fileName);
  fs.writeFileSync(absPath, buffer);
  return `local://${relativePath}`;
}

async function readPrivateFile(storedPath) {
  if (!storedPath) return null;

  if (storedPath.startsWith('supabase://')) {
    if (!supabase) throw new Error('Supabase Storage is not configured to read this file.');
    const rel = storedPath.replace('supabase://', '');
    const { data, error } = await supabase.storage
      .from(config.SUPABASE_STORAGE_BUCKET)
      .download(rel);
    if (error) throw new Error(`Failed to read Supabase file: ${error.message}`);
    const arrayBuffer = await data.arrayBuffer();
    return {
      buffer: Buffer.from(arrayBuffer),
      filename: path.basename(rel),
      mimeType: data.type || 'application/octet-stream',
    };
  }

  const rel = storedPath.replace('local://', '');
  const absPath = path.resolve(config.UPLOAD_DIR, rel);
  if (!absPath.startsWith(path.resolve(config.UPLOAD_DIR))) {
    throw new Error('Invalid file path');
  }
  if (!fs.existsSync(absPath)) return null;

  const ext = path.extname(absPath).toLowerCase();
  const mimeMap = {
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.webp': 'image/webp',
    '.pdf': 'application/pdf',
  };
  return {
    buffer: fs.readFileSync(absPath),
    filename: path.basename(absPath),
    mimeType: mimeMap[ext] || 'application/octet-stream',
  };
}

module.exports = {
  useSupabaseStorage,
  savePrivateFile,
  readPrivateFile,
};
