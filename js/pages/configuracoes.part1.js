document.addEventListener('DOMContentLoaded', () => {
      const savedSize = localStorage.getItem('fly_font_size');
      if (savedSize === 'small') document.documentElement.style.fontSize = '14px';
      else if (savedSize === 'large') document.documentElement.style.fontSize = '18px';
      else document.documentElement.style.fontSize = '16px';
    });
