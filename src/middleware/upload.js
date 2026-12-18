const fs = require('fs');
const path = require('path');
const multer = require('multer');

const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5MB
const ALLOWED_EXTENSIONS = new Set(['.jpeg', '.jpg', '.png', '.webp', '.gif']);
const ALLOWED_MIMETYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif'
]);

function createStorage(subfolder) {
  const uploadDir = path.join(__dirname, '..', '..', 'uploads', subfolder);
  fs.mkdirSync(uploadDir, { recursive: true });

  return multer.diskStorage({
    destination: (req, file, cb) => {
      fs.mkdirSync(uploadDir, { recursive: true });
      cb(null, uploadDir);
    },
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
      cb(null, `${uniqueSuffix}${ext}`);
    }
  });
}

function imageFileFilter(req, file, cb) {
  const ext = path.extname(file.originalname).toLowerCase();
  const mime = (file.mimetype || '').toLowerCase();

  if (ALLOWED_EXTENSIONS.has(ext) && ALLOWED_MIMETYPES.has(mime)) {
    return cb(null, true);
  }

  const err = new Error('Only image files (jpeg, jpg, png, webp, gif) are allowed.');
  err.status = 400;
  return cb(err, false);
}

const uploadAvatar = multer({
  storage: createStorage('avatars'),
  limits: { fileSize: MAX_FILE_SIZE },
  fileFilter: imageFileFilter
});

const uploadPostImage = multer({
  storage: createStorage('posts'),
  limits: { fileSize: MAX_FILE_SIZE },
  fileFilter: imageFileFilter
});

module.exports = {
  uploadAvatar,
  uploadPostImage
};
