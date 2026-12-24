import { normalizePhone } from "./phone";

// The country list for phone numbers: India, the UAE and the rest of the GCC first, then everyone else.
// Countries that share a code share an entry, because the code is all that is saved.

export interface Country {
  /** With the plus, e.g. "+971". */
  code: string;
  short: string;
  name: string;
  /** Digits in a usual mobile number, where we know it. Only used for a hint. */
  digits?: number;
}

const list = (s: string): Country[] =>
  s.trim().split("\n").map((line) => {
    const [name, short, code, digits] = line.split("|").map((x) => x.trim());
    return { name, short, code: `+${code}`, ...(digits ? { digits: Number(digits) } : {}) };
  });

export const FIRST_COUNTRIES = list(`
India|IN|91|10
United Arab Emirates|AE|971|9
Saudi Arabia|SA|966|9
Qatar|QA|974|8
Kuwait|KW|965|8
Oman|OM|968|8
Bahrain|BH|973|8`);

export const OTHER_COUNTRIES = list(`
Afghanistan|AF|93
Albania|AL|355
Algeria|DZ|213
Andorra|AD|376
Angola|AO|244
Argentina|AR|54
Armenia|AM|374
Aruba|AW|297
Australia|AU|61|9
Austria|AT|43
Azerbaijan|AZ|994
Bangladesh|BD|880
Belarus|BY|375
Belgium|BE|32
Belize|BZ|501
Benin|BJ|229
Bhutan|BT|975
Bolivia|BO|591
Bosnia and Herzegovina|BA|387
Botswana|BW|267
Brazil|BR|55
Brunei|BN|673
Bulgaria|BG|359
Burkina Faso|BF|226
Burundi|BI|257
Cambodia|KH|855
Cameroon|CM|237
Cape Verde|CV|238
Central African Republic|CF|236
Chad|TD|235
Chile|CL|56
China|CN|86
Colombia|CO|57
Comoros|KM|269
Congo (Brazzaville)|CG|242
Congo (Kinshasa)|CD|243
Cook Islands|CK|682
Costa Rica|CR|506
Croatia|HR|385
Cuba|CU|53
Curaçao and Caribbean Netherlands|CW|599
Cyprus|CY|357
Czechia|CZ|420
Denmark|DK|45
Djibouti|DJ|253
Ecuador|EC|593
Egypt|EG|20
El Salvador|SV|503
Equatorial Guinea|GQ|240
Eritrea|ER|291
Estonia|EE|372
Eswatini|SZ|268
Ethiopia|ET|251
Falkland Islands|FK|500
Faroe Islands|FO|298
Fiji|FJ|679
Finland|FI|358
France|FR|33|9
French Guiana|GF|594
French Polynesia|PF|689
Gabon|GA|241
Gambia|GM|220
Georgia|GE|995
Germany|DE|49
Ghana|GH|233
Gibraltar|GI|350
Greece|GR|30
Greenland|GL|299
Guadeloupe|GP|590
Guatemala|GT|502
Guinea|GN|224
Guinea-Bissau|GW|245
Guyana|GY|592
Haiti|HT|509
Honduras|HN|504
Hong Kong|HK|852
Hungary|HU|36
Iceland|IS|354
Indonesia|ID|62
Iran|IR|98
Iraq|IQ|964
Ireland|IE|353
Israel|IL|972
Italy|IT|39
Ivory Coast|CI|225
Japan|JP|81
Jordan|JO|962
Kenya|KE|254
Kiribati|KI|686
Kosovo|XK|383
Kyrgyzstan|KG|996
Laos|LA|856
Latvia|LV|371
Lebanon|LB|961
Lesotho|LS|266
Liberia|LR|231
Libya|LY|218
Liechtenstein|LI|423
Lithuania|LT|370
Luxembourg|LU|352
Macau|MO|853
Madagascar|MG|261
Malawi|MW|265
Malaysia|MY|60
Maldives|MV|960
Mali|ML|223
Malta|MT|356
Marshall Islands|MH|692
Martinique|MQ|596
Mauritania|MR|222
Mauritius|MU|230
Mexico|MX|52
Micronesia|FM|691
Moldova|MD|373
Monaco|MC|377
Mongolia|MN|976
Montenegro|ME|382
Morocco|MA|212
Mozambique|MZ|258
Myanmar|MM|95
Namibia|NA|264
Nauru|NR|674
Nepal|NP|977
Netherlands|NL|31
New Caledonia|NC|687
New Zealand|NZ|64
Nicaragua|NI|505
Niger|NE|227
Nigeria|NG|234
Niue|NU|683
North Korea|KP|850
North Macedonia|MK|389
Norway|NO|47
Pakistan|PK|92|10
Palau|PW|680
Palestine|PS|970
Panama|PA|507
Papua New Guinea|PG|675
Paraguay|PY|595
Peru|PE|51
Philippines|PH|63
Poland|PL|48
Portugal|PT|351
Réunion and Mayotte|RE|262
Romania|RO|40
Russia and Kazakhstan|RU|7
Rwanda|RW|250
Saint Helena|SH|290
Saint Pierre and Miquelon|PM|508
Samoa|WS|685
San Marino|SM|378
São Tomé and Príncipe|ST|239
Senegal|SN|221
Serbia|RS|381
Seychelles|SC|248
Sierra Leone|SL|232
Singapore|SG|65|8
Slovakia|SK|421
Slovenia|SI|386
Solomon Islands|SB|677
Somalia|SO|252
South Africa|ZA|27
South Korea|KR|82
South Sudan|SS|211
Spain|ES|34
Sri Lanka|LK|94|9
Sudan|SD|249
Suriname|SR|597
Sweden|SE|46
Switzerland|CH|41
Syria|SY|963
Taiwan|TW|886
Tajikistan|TJ|992
Tanzania|TZ|255
Thailand|TH|66
Timor-Leste|TL|670
Togo|TG|228
Tokelau|TK|690
Tonga|TO|676
Tunisia|TN|216
Türkiye|TR|90
Turkmenistan|TM|993
Tuvalu|TV|688
Uganda|UG|256
Ukraine|UA|380
United Kingdom|GB|44|10
United States, Canada and Caribbean|US|1|10
Uruguay|UY|598
Uzbekistan|UZ|998
Vanuatu|VU|678
Venezuela|VE|58
Vietnam|VN|84
Wallis and Futuna|WF|681
Yemen|YE|967
Zambia|ZM|260
Zimbabwe|ZW|263`);

const BY_CODE = new Map([...FIRST_COUNTRIES, ...OTHER_COUNTRIES].map((c) => [c.code, c]));
export const countryOf = (code: string): Country | undefined => BY_CODE.get(code);

/** Splits a saved number into the country picker and the number box. */
export function splitPhone(value: string, defaultCode: string): { code: string; national: string } {
  const spaced = /^(\+\d{1,3}) (.*)$/.exec(value);
  if (spaced && (BY_CODE.has(spaced[1]) || spaced[1] === defaultCode)) return { code: spaced[1], national: spaced[2] };
  const p = normalizePhone(value, defaultCode);
  return p.valid ? { code: p.countryCode, national: p.national } : { code: defaultCode, national: value.trim() };
}

/**
 * What was typed or pasted into the number box, as "+971 50 123 4567", or "" when it holds no digits.
 * A whole number with its own country code moves the picker to that country.
 */
export function joinPhone(code: string, typed: string): string {
  const digits = typed.replace(/\D/g, "");
  if (/^\s*(\+|00)/.test(typed) && digits.length >= 9) {
    const p = normalizePhone(typed, code);
    if (p.valid && BY_CODE.has(p.countryCode)) return `${p.countryCode} ${p.national}`;
  }
  // "91 98470 12345" pasted without the plus.
  const own = code.slice(1);
  const usual = countryOf(code)?.digits;
  if (usual && digits.length === own.length + usual && digits.startsWith(own)) return `${code} ${digits.slice(own.length)}`;
  return digits ? `${code} ${typed.replace(/[^\d\s-]/g, "").replace(/^\s+/, "")}` : "";
}

/** A gentle warning, or null. Landlines and unusual numbers can still be saved. */
export function phoneWarning(value: string, defaultCode: string): string | null {
  if (!value.trim()) return null;
  const p = normalizePhone(value, defaultCode);
  if (!p.valid) return "This does not look like a full phone number.";
  const c = countryOf(p.countryCode);
  if (!c?.digits || p.national.length === c.digits) return null;
  return `Mobile numbers in ${c.name} usually have ${c.digits} digits. This one has ${p.national.length}. Check the number and the country.`;
}
