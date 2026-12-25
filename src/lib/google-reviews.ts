/**
 * Real Google reviews of the Ark Fiduciaire SA listing (cid 14946625157719331801),
 * shown in the home page testimonials carousel (docs/DECISIONS.md, 24.12.2026).
 *
 * - `text` is the review exactly as posted on Google, word for word (no typo
 *   fixes); paragraph breaks are kept as "\n".
 * - `translations` gives a translation for every site locale other than the
 *   review's own language; it is always shown labelled, under the original.
 * - Order is the display order: Pierre S. and Mathis L. first (owner
 *   decision), then by date, newest first.
 * - Never add a review that is not on the Google listing, never edit a text,
 *   and never add Review/AggregateRating markup (self-serving reviews).
 */
export type ReviewLocale = "fr" | "en" | "de" | "es" | "pt";

export interface GoogleReview {
  /** First name and initial of the last name, as shown on the site. */
  name: string;
  /** Month of the review on Google, YYYY-MM. */
  date: string;
  rating: number;
  /** BCP 47 language of the original text. */
  lang: string;
  text: string;
  translations: Partial<Record<ReviewLocale, string>>;
}

export const GOOGLE_REVIEWS: readonly GoogleReview[] = [
  {
    name: "Pierre S.",
    date: "2026-07",
    rating: 5,
    lang: "en",
    text: "After two years working with Ark Fiduciaire SA, I can confidently recommend their services. They handled the transfer of my company from my previous fiduciary with professionalism, empathy, and remarkable attention to detail. Throughout the process, they were accommodating, responsive, and genuinely supportive. I am extremely pleased with their service and grateful to have them as a trusted partner.",
    translations: {
      fr: "Après deux ans de collaboration avec Ark Fiduciaire SA, je recommande leurs services en toute confiance. Ils ont géré le transfert de ma société depuis ma précédente fiduciaire avec professionnalisme, empathie et un souci du détail remarquable. Tout au long du processus, ils se sont montrés arrangeants, réactifs et sincèrement présents. Je suis extrêmement satisfait de leur service et reconnaissant de pouvoir compter sur eux comme partenaire de confiance.",
      de: "Nach zwei Jahren Zusammenarbeit mit Ark Fiduciaire SA kann ich ihre Dienstleistungen guten Gewissens empfehlen. Sie haben den Wechsel meiner Firma von meinem früheren Treuhänder mit Professionalität, Einfühlungsvermögen und bemerkenswerter Sorgfalt begleitet. Während des ganzen Prozesses waren sie entgegenkommend, reaktionsschnell und wirklich unterstützend. Ich bin mit ihrem Service äusserst zufrieden und dankbar, sie als Partner meines Vertrauens zu haben.",
      es: "Tras dos años trabajando con Ark Fiduciaire SA, puedo recomendar sus servicios con total confianza. Gestionaron el traspaso de mi empresa desde mi anterior fiduciaria con profesionalidad, empatía y una notable atención al detalle. Durante todo el proceso se mostraron flexibles, atentos y realmente implicados. Estoy muy satisfecho con su servicio y agradecido de tenerlos como socio de confianza.",
      pt: "Depois de dois anos a trabalhar com a Ark Fiduciaire SA, posso recomendar os seus serviços com toda a confiança. Trataram da transferência da minha empresa a partir da minha anterior fiduciária com profissionalismo, empatia e uma atenção notável ao detalhe. Ao longo de todo o processo, foram flexíveis, rápidos a responder e verdadeiramente prestáveis. Estou extremamente satisfeito com o serviço e grato por os ter como parceiro de confiança.",
    },
  },
  {
    name: "Mathis L.",
    date: "2026-10",
    rating: 5,
    lang: "fr",
    text: "Une équipe à l'écoute, professionnelle et compétente, qui maîtrise parfaitement son domaine !",
    translations: {
      en: "A team that listens, professional and competent, with a perfect command of its field!",
      de: "Ein Team, das zuhört, professionell und kompetent ist und sein Fachgebiet perfekt beherrscht!",
      es: "¡Un equipo que escucha, profesional y competente, que domina perfectamente su campo!",
      pt: "Uma equipa atenta, profissional e competente, que domina perfeitamente a sua área!",
    },
  },
  {
    name: "Peter K.",
    date: "2026-12",
    rating: 5,
    lang: "uk",
    text: "Професійна команда. Я задоволений нашою співпрацею. Насправді вони заслуговують 5+.",
    translations: {
      fr: "Une équipe professionnelle. Je suis satisfait de notre collaboration. En réalité, ils méritent 5+.",
      en: "A professional team. I am satisfied with our cooperation. In fact, they deserve 5+.",
      de: "Ein professionelles Team. Ich bin mit unserer Zusammenarbeit zufrieden. Eigentlich verdienen sie 5+.",
      es: "Un equipo profesional. Estoy satisfecho con nuestra colaboración. En realidad, merecen un 5+.",
      pt: "Uma equipa profissional. Estou satisfeito com a nossa colaboração. Na verdade, merecem 5+.",
    },
  },
  {
    name: "Sebastien P.",
    date: "2026-12",
    rating: 5,
    lang: "en",
    text: "Fantastic service. Samuel takes the time to explain every step clearly and make sure we understand our options. His breadth of expertise means we can turn to him for a wide range of needs and have one trusted point of contact. I'd highly recommend him.",
    translations: {
      fr: "Un service fantastique. Samuel prend le temps d’expliquer clairement chaque étape et de s’assurer que nous comprenons nos options. L’étendue de son expertise nous permet de nous tourner vers lui pour des besoins très variés et d’avoir un seul interlocuteur de confiance. Je le recommande vivement.",
      de: "Fantastischer Service. Samuel nimmt sich die Zeit, jeden Schritt klar zu erklären und sicherzustellen, dass wir unsere Optionen verstehen. Dank seiner breiten Expertise können wir uns mit den unterschiedlichsten Anliegen an ihn wenden und haben einen einzigen Ansprechpartner unseres Vertrauens. Ich kann ihn sehr empfehlen.",
      es: "Un servicio fantástico. Samuel se toma el tiempo de explicar cada paso con claridad y de asegurarse de que entendemos nuestras opciones. La amplitud de su experiencia nos permite recurrir a él para necesidades muy diversas y tener un único interlocutor de confianza. Lo recomiendo encarecidamente.",
      pt: "Um serviço fantástico. O Samuel dedica tempo a explicar claramente cada etapa e a garantir que compreendemos as nossas opções. A amplitude dos seus conhecimentos permite-nos recorrer a ele para necessidades muito variadas e ter um único interlocutor de confiança. Recomendo-o vivamente.",
    },
  },
  {
    name: "Thomas D.",
    date: "2026-12",
    rating: 5,
    lang: "fr",
    text: "Nous sommes clients de ce cabinet depuis le mois d'août et sommes très satisfaits de leur professionnalisme, de leur disponibilité et de leur réactivité.\nIls répondent quotidiennement aux besoins de notre société et nous accompagnent dans l'ensemble de nos démarches. Un simple coup de téléphone nous permet souvent d'économiser plusieurs heures de travail.\nC'est un véritable plaisir de pouvoir compter sur une équipe compétente, à l'écoute et de confiance.\nNous recommandons vivement ce cabinet !",
    translations: {
      en: "We have been clients of this firm since August and are very satisfied with their professionalism, availability and responsiveness.\nThey respond to our company’s needs every day and support us in all our formalities. A simple phone call often saves us several hours of work.\nIt is a real pleasure to be able to count on a competent, attentive and trustworthy team.\nWe highly recommend this firm!",
      de: "Wir sind seit August Kunden dieser Kanzlei und mit ihrer Professionalität, Verfügbarkeit und Reaktionsschnelligkeit sehr zufrieden.\nSie gehen täglich auf die Bedürfnisse unseres Unternehmens ein und begleiten uns bei allen unseren Formalitäten. Ein einfacher Anruf erspart uns oft mehrere Stunden Arbeit.\nEs ist eine echte Freude, auf ein kompetentes, aufmerksames und vertrauenswürdiges Team zählen zu können.\nWir empfehlen diese Kanzlei wärmstens!",
      es: "Somos clientes de este despacho desde agosto y estamos muy satisfechos con su profesionalidad, su disponibilidad y su capacidad de respuesta.\nAtienden a diario las necesidades de nuestra empresa y nos acompañan en todos nuestros trámites. Una simple llamada nos permite a menudo ahorrar varias horas de trabajo.\nEs un verdadero placer poder contar con un equipo competente, atento y de confianza.\n¡Recomendamos encarecidamente este despacho!",
      pt: "Somos clientes deste gabinete desde agosto e estamos muito satisfeitos com o seu profissionalismo, a sua disponibilidade e a sua capacidade de resposta.\nRespondem diariamente às necessidades da nossa empresa e acompanham-nos em todos os nossos procedimentos. Um simples telefonema permite-nos muitas vezes poupar várias horas de trabalho.\nÉ um verdadeiro prazer poder contar com uma equipa competente, atenta e de confiança.\nRecomendamos vivamente este gabinete!",
    },
  },
  {
    name: "Alan W.",
    date: "2026-11",
    rating: 5,
    lang: "en",
    text: "The team at Ark Fiduciaire are both professional and thorough with a realistic pricing expectation that builds relationships for the long term. I can only recommend them highly.",
    translations: {
      fr: "L’équipe d’Ark Fiduciaire est à la fois professionnelle et rigoureuse, avec des prix réalistes qui construisent des relations sur le long terme. Je ne peux que la recommander vivement.",
      de: "Das Team von Ark Fiduciaire arbeitet professionell und gründlich, mit realistischen Preisvorstellungen, die langfristige Beziehungen aufbauen. Ich kann es nur wärmstens empfehlen.",
      es: "El equipo de Ark Fiduciaire es a la vez profesional y riguroso, con unos precios realistas que construyen relaciones a largo plazo. Solo puedo recomendarlo encarecidamente.",
      pt: "A equipa da Ark Fiduciaire é profissional e rigorosa, com preços realistas que constroem relações a longo prazo. Só posso recomendá-la vivamente.",
    },
  },
  {
    name: "Claude G.",
    date: "2026-11",
    rating: 5,
    lang: "fr",
    text: "Une équipe hautement professionnelle, particulièrement attentive aux besoins du client, qui se distingue la qualité de son accompagnement.",
    translations: {
      en: "A highly professional team, particularly attentive to the client’s needs, that stands out for the quality of its support.",
      de: "Ein hochprofessionelles Team, das besonders auf die Bedürfnisse der Kunden eingeht und sich durch die Qualität seiner Begleitung auszeichnet.",
      es: "Un equipo altamente profesional, especialmente atento a las necesidades del cliente, que destaca por la calidad de su acompañamiento.",
      pt: "Uma equipa altamente profissional, particularmente atenta às necessidades do cliente, que se distingue pela qualidade do seu acompanhamento.",
    },
  },
  {
    name: "Gene Z.",
    date: "2026-11",
    rating: 5,
    lang: "en",
    text: "Professional service at fair prices",
    translations: {
      fr: "Un service professionnel à des prix justes",
      de: "Professioneller Service zu fairen Preisen",
      es: "Servicio profesional a precios justos",
      pt: "Serviço profissional a preços justos",
    },
  },
  {
    name: "Sergey D.",
    date: "2026-10",
    rating: 5,
    lang: "en",
    text: "Very great and professional services!",
    translations: {
      fr: "Des services vraiment excellents et professionnels !",
      de: "Wirklich grossartige und professionelle Dienstleistungen!",
      es: "¡Servicios realmente excelentes y profesionales!",
      pt: "Serviços realmente excelentes e profissionais!",
    },
  },
];
