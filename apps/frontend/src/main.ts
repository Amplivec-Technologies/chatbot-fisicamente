import { initializeChat } from './chat';
import './styles.css';

const viewport = window.visualViewport;

if (viewport !== null) {
  const updateViewport = () => {
    const isUnzoomed = viewport.scale === 1;
    const rootStyle = document.documentElement.style;

    rootStyle.setProperty(
      '--visual-viewport-height',
      isUnzoomed ? `${viewport.height}px` : '',
    );

    rootStyle.setProperty(
      '--visual-viewport-top',
      isUnzoomed ? `${viewport.offsetTop}px` : '',
    );
  };

  viewport.addEventListener('resize', updateViewport);
  viewport.addEventListener('scroll', updateViewport);
  updateViewport();
}

initializeChat(document);
