import { initializeChat } from './chat';
import './styles.css';

const viewport = window.visualViewport;
const conversation = document.getElementById('conversation');
const shell = conversation?.parentElement;

if (viewport && conversation && shell) {
  const root = document.documentElement;
  let wasCompact = false;

  const updateViewportOffset = (): void => {
    if (viewport.scale === 1) {
      root.style.setProperty(
        '--visual-viewport-top',
        `${viewport.offsetTop}px`,
      );
    } else {
      root.style.removeProperty('--visual-viewport-top');
    }
  };

  const updateViewport = (): void => {
    const previousTop = wasCompact
      ? shell.getBoundingClientRect().top -
        conversation.getBoundingClientRect().top
      : conversation.scrollTop;

    const wasAtEnd =
      wasCompact &&
      shell.scrollHeight - shell.clientHeight - shell.scrollTop <= 1;

    if (viewport.scale === 1) {
      root.classList.toggle(
        'chat-viewport-reduced',
        Math.round(viewport.height) < root.clientHeight,
      );

      root.style.setProperty(
        '--visual-viewport-height',
        `${viewport.height}px`,
      );
    } else {
      root.style.removeProperty('--visual-viewport-height');
      root.classList.remove('chat-viewport-reduced');
    }

    updateViewportOffset();

    const isCompact = getComputedStyle(conversation).overflowY === 'visible';

    if (isCompact !== wasCompact) {
      // Traslada la posición de lectura entre el chat y la conversación.

      if (isCompact && previousTop > 0) {
        const conversationTop =
          conversation.getBoundingClientRect().top -
          shell.getBoundingClientRect().top;

        shell.scrollTop += conversationTop + previousTop;
      } else if (!isCompact) {
        conversation.scrollTo({
          top: wasAtEnd ? conversation.scrollHeight : previousTop,
          behavior: 'instant',
        });
      }

      wasCompact = isCompact;
    }
  };

  viewport.addEventListener('resize', updateViewport);
  viewport.addEventListener('scroll', updateViewportOffset);
  updateViewport();
}

initializeChat(document);
