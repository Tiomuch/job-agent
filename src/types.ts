export interface Vacancy {
  /** Stable ID taken from the vacancy URL (not from RSS guid, which changes). */
  id: string;
  url: string;
  title: string;
  company: string | null;
  salaryText: string | null;
  salaryMin: number | null;
  salaryMax: number | null;
  /** true only if the title explicitly says "віддалено" */
  remote: boolean;
  abroad: boolean;
  locations: string[];
  publishedAt: string | null;
  /** Plain-text description (HTML stripped). */
  description: string;
}

export type Label = 0 | 1 | 2;

export interface LabeledVacancy {
  myScore: Label;
  myReason: string;
  vacancy: Vacancy;
}
