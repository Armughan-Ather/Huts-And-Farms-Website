import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load environment variables from backend/.env
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

// Verify DATABASE_URL is loaded
if (!process.env.DATABASE_URL) {
  console.error('❌ DATABASE_URL not found in environment variables');
  console.error('Current working directory:', process.cwd());
  console.error('Looking for .env at:', path.resolve(__dirname, '../../.env'));
  process.exit(1);
}

console.log('✅ Environment variables loaded');
console.log('Running payment screenshot column migration...');

// Import after env is loaded
const { default: addPaymentScreenshotColumn } = await import('./addPaymentScreenshotColumn.js');

addPaymentScreenshotColumn()
  .then(() => {
    console.log('✅ Migration completed successfully!');
    process.exit(0);
  })
  .catch((error) => {
    console.error('❌ Migration failed:', error);
    process.exit(1);
  });
