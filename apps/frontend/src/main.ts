import { initializeChat } from './chat';
import './styles.css';

const viewport = window.visualViewport;

if (viewport !== null) {
  const updateViewportHeight = () => {
    const height = viewport.scale === 1 ? `${viewport.height}px` : '';
    document.documentElement.style.setProperty(
      '--visual-viewport-height',
      height,
    );
  };

  viewport.addEventListener('resize', updateViewportHeight);
  updateViewportHeight();
}

initializeChat(document);
