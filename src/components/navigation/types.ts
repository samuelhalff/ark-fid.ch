export type NavData = {
  labels: {
    home: string;
    whatsapp: string;
    team: string;
    services: string;
    allServices: string;
    agent: string;
    ressources: string;
    about: string;
    contact: string;
    mobileNavigation: string;
    primaryNavigation: string;
    openMenu: string;
    closeMenu: string;
    toggleTheme: string;
    appearance: string;
    theme: string;
    themeLight: string;
    themeDark: string;
    themeSystem: string;
    language: string;
    /** Template with a {language} placeholder. */
    switchLanguage: string;
  };
  services: Array<{
    href: string;
    title: string;
    description: string;
  }>;
};
