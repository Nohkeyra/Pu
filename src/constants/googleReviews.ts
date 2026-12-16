export const GOOGLE_REVIEWS_URL = 'https://maps.app.goo.gl/F1aswiA657kzhf298';

export interface GoogleReviewExcerpt {
  /** Quoted exactly as stored; never edited, shortened or corrected. */
  text: string;
  name: string;
  rating: number;
  tag?: string;
  /** Google showed this review translated from another language. */
  translated?: boolean;
}

/** Owner decision L5 (2026-12-15): the 3–4 Google reviews most about the food,
 *  the service and the value, quoted verbatim. Reviews about parking, tickets
 *  or problems settling a bill stay out. */
export const REVIEWS: GoogleReviewExcerpt[] = [
  {
    text: "Best to eat here, the food is delicious. Pak Usop is friendly and accommodating. Cheap price is worth it. Can repeat",
    name: 'Sarina Yusuf',
    rating: 5,
    tag: 'Dine-in • Breakfast',
    translated: true,
  },
  {
    text: "I happend to see this restaurant on google map and decided to try, The Food was SO GOOD and even the drink. The price is really cheap def recommended 👌👌",
    name: 'Buachompoo Rerksuitthirat',
    rating: 5,
    tag: 'Dine-in • Lunch',
  },
  {
    text: "I ordered Soto Ayam, topped with delicious deep-fried potato dumplings, for RM8.50. It was filled with lots of toppings, including potatoes and kamaboko fish cakes. It's closed on the weekend, so I was glad I went during the only time I could.",
    name: '大渕真志',
    rating: 5,
    tag: 'Dine-in • Soto Ayam',
    translated: true,
  },
  {
    text: "Soto Ayam was delicious. The price is really good for the area where is located.",
    name: 'Carol Pitta',
    rating: 5,
    tag: 'Dine-in • Soto Ayam',
  },
];
