import "server-only";

import { gutenbergBase } from "./http";
import type { LibraryBook } from "./types";

/**
 * The shelf people see when they open the library: well-known books that are in the public
 * domain, all from Project Gutenberg. It is plain data, so the shelf shows without asking
 * any source for a list. Each line is [Project Gutenberg number, title, author, language, year first published].
 */
type Line = [id: number, title: string, author: string, language: string, year: number | null];

const SHELVES: { title: string; books: Line[] }[] = [
  {
    title: "Mind and discipline",
    books: [
      [2680, "Meditations", "Marcus Aurelius", "en", null],
      [45109, "The Enchiridion", "Epictetus", "en", null],
      [4507, "As a Man Thinketh", "James Allen", "en", 1903],
      [2944, "Essays: First Series", "Ralph Waldo Emerson", "en", 1841],
      [132, "The Art of War", "Sun Tzu", "en", null],
      [2274, "How to Live on 24 Hours a Day", "Arnold Bennett", "en", 1908],
      [1497, "The Republic", "Plato", "en", null],
      [5827, "The Problems of Philosophy", "Bertrand Russell", "en", 1912],
    ],
  },
  {
    title: "Money and work",
    books: [
      [3300, "The Wealth of Nations", "Adam Smith", "en", 1776],
      [8581, "The Art of Money Getting", "P. T. Barnum", "en", 1880],
      [368, "Acres of Diamonds", "Russell H. Conwell", "en", 1915],
      [1232, "The Prince", "Niccolò Machiavelli", "en", 1532],
      [17976, "Autobiography of Andrew Carnegie", "Andrew Carnegie", "en", 1920],
      [16317, "The Art of Public Speaking", "Dale Carnegie, J. Berg Esenwein", "en", 1915],
    ],
  },
  {
    title: "Spirit and meaning",
    books: [
      [216, "Tao Te Ching", "Laozi", "en", null],
      [2500, "Siddhartha", "Hermann Hesse", "en", 1922],
      [58585, "The Prophet", "Kahlil Gibran", "en", 1923],
      [3296, "The Confessions of Saint Augustine", "Augustine of Hippo", "en", null],
      [1653, "The Imitation of Christ", "Thomas à Kempis", "en", null],
      [2017, "The Dhammapada", "Translated by F. Max Müller", "en", null],
      [1998, "Thus Spake Zarathustra", "Friedrich Nietzsche", "en", 1883],
    ],
  },
  {
    title: "Lives worth reading",
    books: [
      [20203, "The Autobiography of Benjamin Franklin", "Benjamin Franklin", "en", 1791],
      [2376, "Up from Slavery", "Booker T. Washington", "en", 1901],
      [23, "Narrative of the Life of Frederick Douglass", "Frederick Douglass", "en", 1845],
      [408, "The Souls of Black Folk", "W. E. B. Du Bois", "en", 1903],
      [2397, "The Story of My Life", "Helen Keller", "en", 1903],
      [205, "Walden", "Henry David Thoreau", "en", 1854],
      [34901, "On Liberty", "John Stuart Mill", "en", 1859],
    ],
  },
  {
    title: "Great stories",
    books: [
      [1342, "Pride and Prejudice", "Jane Austen", "en", 1813],
      [84, "Frankenstein", "Mary Shelley", "en", 1818],
      [2701, "Moby Dick", "Herman Melville", "en", 1851],
      [345, "Dracula", "Bram Stoker", "en", 1897],
      [1727, "The Odyssey", "Homer", "en", null],
      [1184, "The Count of Monte Cristo", "Alexandre Dumas", "en", 1844],
      [1661, "The Adventures of Sherlock Holmes", "Arthur Conan Doyle", "en", 1892],
      [1260, "Jane Eyre", "Charlotte Brontë", "en", 1847],
      [2554, "Crime and Punishment", "Fyodor Dostoyevsky", "en", 1866],
      [174, "The Picture of Dorian Gray", "Oscar Wilde", "en", 1890],
      [11, "Alice’s Adventures in Wonderland", "Lewis Carroll", "en", 1865],
      [64317, "The Great Gatsby", "F. Scott Fitzgerald", "en", 1925],
    ],
  },
  {
    title: "Em português",
    books: [
      [3333, "Os Lusíadas", "Luís de Camões", "pt", 1572],
      [40409, "Os Maias", "Eça de Queirós", "pt", 1888],
      [55752, "Dom Casmurro", "Machado de Assis", "pt", 1899],
      [54829, "Memórias Póstumas de Brás Cubas", "Machado de Assis", "pt", 1881],
    ],
  },
];

const toBook = ([id, title, author, language, year]: Line): LibraryBook => ({
  id: `gutenberg:${id}`,
  source: "gutenberg",
  title,
  author,
  // The stand-in used by the tests serves these too, so a test never reaches for the real site.
  cover: `${gutenbergBase()}/cache/epub/${id}/pg${id}.cover.medium.jpg`,
  language,
  year,
  sourceUrl: `https://www.gutenberg.org/ebooks/${id}`,
});

/** The shelves, each with its name. The names are English; a page translates them. */
export const SHELF_TITLES = SHELVES.map((s) => s.title);
export const shelves = (): { title: string; books: LibraryBook[] }[] => SHELVES.map((s) => ({ title: s.title, books: s.books.map(toBook) }));
export const shelf = (): LibraryBook[] => SHELVES.flatMap((s) => s.books.map(toBook));

/** A shelf book by its Project Gutenberg number, so it can be opened even when the catalogue is down. */
export function shelfBook(id: string): LibraryBook | null {
  for (const s of SHELVES) for (const line of s.books) if (String(line[0]) === id) return toBook(line);
  return null;
}
