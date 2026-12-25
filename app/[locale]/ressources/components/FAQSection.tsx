import FaqList from "@/src/components/site/faq-list";

interface FAQItem {
  q: string;
  a: string;
}

export default function FAQSection({
  faq,
  locale: _locale,
}: {
  faq: { Title?: string; Items?: FAQItem[] };
  locale: string;
}) {
  if (!faq?.Items || !faq.Items.length) return null;

  return (
    <section className="mt-20 mb-24" aria-labelledby="faq-heading">
      <h2 id="faq-heading" className="text-2xl font-semibold mb-8">
        {faq.Title || "Frequently asked questions"}
      </h2>
      <FaqList entries={faq.Items.map((item) => ({ question: item.q, answer: item.a }))} />
    </section>
  );
}
