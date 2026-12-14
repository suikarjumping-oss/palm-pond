import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import Pond from './pond/Pond';
import './index.css';

// 先用裝置的明體開池；外部字型仍可換回，不讓它擋住第一餐，也不用 inline onload。
const type = document.querySelector<HTMLLinkElement>('#pond-type');
if (type) {
  const apply = () => { type.media = 'all'; };
  if (type.sheet) apply();
  else type.addEventListener('load', apply, { once: true });
}

// iOS Safari 的雙指會放大整頁；池子自己處理縮放，所以擋掉瀏覽器的。
document.addEventListener('gesturestart', (event) => event.preventDefault());

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Pond />
  </StrictMode>,
);
