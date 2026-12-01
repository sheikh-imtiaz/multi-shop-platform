// Image upload with Multer. Files are saved in server/uploads/images.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const { AppError } = require('../utils/helpers');

const IMAGE_DIR = path.join(__dirname, '..', '..', 'uploads', 'images');
fs.mkdirSync(IMAGE_DIR, { recursive: true }); // create the folder if it is missing

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, IMAGE_DIR),
  // Random file name so users cannot overwrite each other's files
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`);
  },
});

const ALLOWED = ['image/jpeg', 'image/png', 'image/webp'];

const uploadImage = multer({
  storage,
  limits: { fileSize: 2 * 1024 * 1024 }, // 2 MB per image
  fileFilter: (req, file, cb) => {
    if (ALLOWED.includes(file.mimetype)) cb(null, true);
    else cb(new AppError('Only JPG, PNG or WEBP images are allowed', 400));
  },
});

// Turn a saved file into the public URL path stored in the database
const fileUrl = (file) => (file ? `/uploads/images/${file.filename}` : undefined);

module.exports = { uploadImage, fileUrl };
