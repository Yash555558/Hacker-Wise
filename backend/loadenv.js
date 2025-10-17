import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

console.log('🔍 Loading .env from:', join(__dirname, '.env'));

try {
  const envFile = readFileSync(join(__dirname, '.env'), 'utf8');
  console.log('🔍 .env file content length:', envFile.length);
  
  const lines = envFile.split('\n');
  console.log('🔍 Number of lines:', lines.length);
  
  lines.forEach((line, index) => {
    const trimmedLine = line.trim();
    if (trimmedLine && !trimmedLine.startsWith('#')) {
      const [key, ...valueParts] = trimmedLine.split('=');
      if (key && valueParts.length > 0) {
        const value = valueParts.join('=');
        process.env[key] = value;
        console.log(`🔍 Set ${key} = ${value}`);
      }
    }
  });
  
  console.log('✅ .env loaded successfully');
  console.log('📋 PORT:', process.env.PORT);
  console.log('📋 MONGODB_URI exists:', !!process.env.MONGODB_URI);
  console.log('📋 JWT_SECRET exists:', !!process.env.JWT_SECRET);
  console.log('📋 JWT_SECRET value:', process.env.JWT_SECRET);
} catch (error) {
  console.error('❌ Error loading .env:', error);
}
