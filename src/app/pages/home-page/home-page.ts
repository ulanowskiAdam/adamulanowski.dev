import { ScreenshotMockup } from '../../components/screenshot-mockup';
import { projects } from '../../content/projects';
import { Street } from '../../components/experience-hero/street';
import type { IndustryId } from '../../components/experience-hero/configurator.store';
import { Component, computed, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ContactForm } from '../../components/contact-form/contact-form';
import { TextReveal } from '../../components/text-reveal';

@Component({
  selector: 'app-home-page',
  imports: [RouterLink, ContactForm, Street, TextReveal, ScreenshotMockup],
  templateUrl: './home-page.html',
  styleUrl: './home-page.scss',
})
export class HomePage {
  readonly selected = signal<IndustryId | null>(null);
  readonly active = computed(() => this.selected() ?? 'gastronomia');
  readonly audience = { gastronomia: 'kawiarni', wizyty: 'salonu', fachowcy: 'serwisu' };
  readonly projects = projects;
  readonly services = [
{
  "path": "/sklepy-internetowe-szczecin",
  "title": "Sklepy internetowe",
  "need": "Chcesz sprzedawać online i sprawnie przekazywać zamówienia do realizacji.",
  "solution": "Buduję sklepy z katalogiem, koszykiem i procesem zamówienia. Zakres oraz koszty ustalamy przed rozpoczęciem.",
  "examples": "WooCommerce · warianty produktów · od 4500 zł netto + VAT",
  "icon": "↗"
},
    {
      path: '/aplikacje-webowe',
      title: 'Aplikacje webowe',
      need: 'Arkusze i gotowe narzędzia przestają wystarczać do codziennej pracy.',
      solution:
        'Buduję aplikacje w przeglądarce, dopasowane do sposobu działania Twojej firmy i potrzeb klientów.',
      examples: 'Panel klienta · rezerwacje · konfigurator wyceny',
      icon: '⊞',
    },
    {
      path: '/integracje-ai',
      title: 'Integracje AI',
      need: 'Chcesz szybciej pracować z dokumentami i odpowiadać na powtarzające się pytania.',
      solution:
        'Łączę AI z Twoimi danymi i narzędziami. Ustalamy, co może działać automatycznie, a co wymaga Twojej kontroli.',
      examples: 'Asystent wiedzy · podsumowania · porządkowanie zapytań',
      icon: '✳',
    },
    {
      path: '/strony-internetowe-dla-firm',
      title: 'Strony internetowe',
      need: 'Chcesz, żeby klient od razu rozumiał Twoją ofertę i wiedział, jak się odezwać.',
      solution:
        'Tworzę czytelne strony, które przedstawiają Twoją firmę i prowadzą do kontaktu - również na telefonie.',
      examples: 'Strona firmowa · landing page · prezentacja oferty',
      icon: '↗',
    },
    {
      path: '/automatyzacja-procesow',
      title: 'Automatyzacje procesów',
      need: 'Kopiujesz dane, pilnujesz terminów i powtarzasz te same czynności.',
      solution:
        'Łączę narzędzia i automatyzuję przepływ informacji, żeby ograniczyć ręczną pracę i przeoczenia.',
      examples: 'Formularz → CRM · przypomnienia · raporty',
      icon: '⇄',
    },
  ];
}
