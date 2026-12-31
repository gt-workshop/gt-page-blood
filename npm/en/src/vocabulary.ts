// The same assets appear in photography, page layout and print production.
// They supply subject context without increasing difficulty on their own.
const visualAssets =
  'illustration artwork image photo photograph picture portrait poster graphic';

const vocabulary = {
  mechanics: {
    context:
      'physics motion speed weight gravity wheel lever force energy friction pulley pendulum',
    ambiguous: 'mass drag thrust impulse momentum recoil',
    specialist:
      'torque inertia joule kinetic vector fulcrum velocity centripetal',
  },
  optics: {
    context:
      'light mirror lens prism laser wave sound beam glass spectrum vibration frequency',
    ambiguous: 'phase crest trough node pitch flux resonance grating hertz',
    specialist: 'photon diffraction refraction wavelength decibel amplitude',
  },
  chemistry: {
    context:
      'chemical acid salt gas metal atom liquid lab reaction mixture molecule chemist laboratory',
    ambiguous:
      'base bond mole buffer charge compound shell catalyst precipitate',
    specialist:
      'ion ph oxide alkali isotope valence molar solute ester proton anion cation reagent alkane ligand',
  },
  astronomy: {
    context:
      'star planet sun moon sky telescope orbit comet galaxy satellite eclipse asteroid astronomer solar lunar constellation',
    ambiguous:
      'disk dwarf cluster transit flare magnitude corona halo nova conjunction',
    specialist:
      'quasar pulsar nebula redshift parallax parsec supernova exoplanet perihelion azimuth ecliptic',
  },
  geology: {
    context:
      'rock soil stone cliff volcano earthquake mountain lava mineral canyon geologist sediment',
    ambiguous: 'plate fault seam crust fold strata vein mantle basin uplift',
    specialist:
      'shale schist gneiss basalt magma seismic dolomite tectonic igneous silt outcrop',
  },
  surveying: {
    context:
      'map surveyor compass globe terrain boundary cartographer atlas gps',
    ambiguous: 'scale bearing contour projection relief elevation grid datum',
    specialist:
      'latitude longitude meridian geodesy theodolite topography triangulation',
  },
  weather: {
    context:
      'weather storm rain cloud snow wind fog forecast thunder hurricane tornado radar sleet meteorologist',
    ambiguous: 'front trough ridge shear depression cell surge',
    specialist:
      'isobar squall vortex dewpoint cirrus cumulus barometric monsoon stratus cumulonimbus',
  },
  genetics: {
    context:
      'gene trait cell tissue protein dna chromosome nucleus heredity mutation genetic membrane',
    ambiguous:
      'strand dominant clone expression splice sequence marker translation',
    specialist:
      'rna allele genome exon codon plasmid locus enzyme mitosis peptide meiosis ribosome helix gamete cytoplasm',
  },
  microbiology: {
    context:
      'bacteria virus germ infection disease immune vaccine microscope lab blood antibody fungus',
    ambiguous: 'strain culture host resistance colony medium isolate',
    specialist:
      'antigen pathogen microbe spore prion phage toxin bacillus agar coccus lymphocyte',
  },
  farming: {
    context:
      'plant seed leaf tree fruit crop farm flower branch stem root garden soil farmer harvest vine orchard pollen',
    ambiguous: 'graft shoot crown cane yield dormant hybrid perennial',
    specialist:
      'xylem phloem rhizome loam scion sepal cultivar tuber stamen pistil germinate tillage',
  },
  zoology: {
    context:
      'animal insect bird fish mammal reptile egg wing feather fin shell beak nest larva',
    ambiguous: 'brood molt spur caste clutch drone gill nymph talon',
    specialist:
      'pupa thorax carapace mandible pupate ovum primate amphibian invertebrate',
  },
  ecology: {
    context:
      'species forest lake animal insect bird fish habitat wildlife ocean predator prey ecosystem',
    ambiguous: 'niche host colony succession invasive diversity',
    specialist:
      'biome trophic plankton benthic estuary biomass symbiosis predation aquatic biodiversity',
  },
  medicine: {
    context:
      'doctor nurse patient hospital surgery blood heart lung clinic surgeon wound disease pulse chest',
    ambiguous:
      'shock stroke shunt arrest discharge clot bypass graft acute icu',
    specialist:
      'stent sepsis cyst lesion infarct thrombus angina ecg biopsy triage suture',
  },
  // Admission cues distinguish a hospital unit from a software acronym
  // without making an unrelated phrase like "admitted his shock" clinical.
  hospitalAdmission: {
    context: 'admission admitted intensive ward ventilator',
    ambiguous: 'icu',
    specialist: '',
  },
  anatomy: {
    context:
      'bone muscle skin joint knee arm leg spine skull nerve tissue brain hip rib ankle',
    ambiguous: 'disc cord socket arch tendon ligament lobe marrow radius',
    specialist:
      'femur tibia ulna fascia lumbar pelvis cartilage vertebra cranial aorta sternum patella',
  },
  pharmacy: {
    context:
      'drug dose pill medicine pharmacy tablet vaccine injection prescription pharmacist medication',
    ambiguous:
      'compound stimulant absorption topical oral tolerance interaction',
    specialist:
      'statin opioid placebo bolus analgesic saline steroid antibiotic sedative insulin',
  },
  geometry: {
    context:
      'shape triangle circle angle square curve graph line geometry diameter',
    ambiguous: 'plane chord arc axis tangent parallel diagonal radius',
    specialist:
      'sine cosine vertex hypotenuse polygon congruent secant bisector',
  },
  algebra: {
    context:
      'equation number fraction sum divide multiply solve algebra variable arithmetic',
    ambiguous: 'root prime factor inverse cube constant radical matrix',
    specialist:
      'scalar tensor polynomial modulo quotient exponent binomial quadratic integer coefficient',
  },
  calculus: {
    context: 'function graph curve equation slope axis calculus infinity',
    ambiguous:
      'limit domain integral derivative gradient differential convergence manifold',
    specialist: 'asymptote logarithm theorem lemma integrand',
  },
  statistics: {
    context:
      'data survey experiment chance sample poll chart probability statistics average distribution',
    ambiguous:
      'mode null bias odds median variance skew residual correlation regression outlier',
    specialist: 'quartile percentile bayesian poisson covariance binomial',
  },
  grammar: {
    context:
      'grammar sentence word noun verb phrase comma language pronoun adjective adverb',
    ambiguous: 'subject object tense clause modifier passive possessive',
    specialist:
      'syntax gerund participle infinitive predicate dative subjunctive genitive nominative',
  },
  linguistics: {
    context:
      'speech language vowel consonant syllable sound accent tongue pronunciation dialect',
    ambiguous: 'stress tone pitch root stem glide blend nasal syllabic',
    specialist:
      'phoneme morpheme schwa fricative diphthong affix lexeme plosive phonetic',
  },
  poetry: {
    context:
      'poem poetry poet rhythm rhyme verse novel story author narrator drama literature prose',
    ambiguous: 'foot couplet refrain stanza canon motif irony allegory',
    specialist:
      'iamb trochee spondee pentameter caesura enjambment sonnet elegy alliteration assonance simile metaphor haiku',
  },
  court: {
    context:
      'law court judge lawyer jury trial lawsuit appeal defendant verdict witness hearing',
    ambiguous: 'motion brief bench plea charge counsel damages bail testimony',
    specialist:
      'tort writ subpoena injunction affidavit remand habeas plaintiff deposition arraignment perjury',
  },
  property: {
    context:
      'property deed land owner estate rent lease heir tenant landlord inheritance mortgage',
    ambiguous: 'title trust grant convey tenure covenant executor beneficiary',
    specialist:
      'lien easement escrow probate bequest lessee trustee intestate lessor grantor',
  },
  markets: {
    context:
      'stock market trade investor exchange broker shares asset price trader investment',
    ambiguous:
      'spread hedge margin bid bear bull rally yield futures equity securities volatility',
    specialist: 'arbitrage forex dividend liquidity brokerage arbitrageur',
  },
  credit: {
    context:
      'loan debt bank bond mortgage lender cash credit borrow interest borrower payment',
    ambiguous: 'yield principal par coupon default maturity collateral',
    specialist: 'tranche debenture refinance annuity accrual underwriting',
  },
  accounting: {
    context:
      'tax bill cost sales budget account payment profit accountant expense income invoice balance payroll',
    ambiguous: 'net gross capital reserve audit liability overhead journal',
    specialist: 'debit ledger payable receivable depreciation fiscal',
  },
  insurance: {
    context:
      'insurance insurer policy accident damage flood coverage insure policyholder',
    ambiguous: 'premium rider liability exclusion claim',
    specialist: 'indemnity actuarial underwrite subrogation',
  },
  programming: {
    context:
      'code program software computer app file script developer programmer coding',
    ambiguous:
      'class string loop branch scope object function bug argument pointer runtime array null',
    specialist:
      'boolean tuple enum regex syntax compiler lambda recursion operand bytecode',
  },
  operatingSystems: {
    context:
      'computer memory disk drive file software storage processor hardware desktop laptop',
    ambiguous: 'thread stack heap fork shell boot buffer kernel cache ram',
    specialist: 'mutex syscall byte daemon cpu gigabyte semaphore inode',
  },
  networking: {
    context:
      'network internet server website router cable connection browser modem wireless wifi',
    ambiguous:
      'port packet host switch route bridge mask socket protocol proxy',
    specialist:
      'tcp udp dns ip lan subnet ethernet bandwidth latency vpn firewall',
  },
  databases: {
    context: 'database data table row column record spreadsheet dataset',
    ambiguous: 'query index shard pivot cursor join',
    specialist: 'sql schema relational nosql mysql postgres',
  },
  circuits: {
    context:
      'wire circuit battery switch motor plug electricity voltage electrician wiring',
    ambiguous:
      'ground drain gate bias phase load fault gain relay resistance current',
    specialist:
      'ohm volt watt diode transistor capacitor impedance anode cathode resistor ampere',
  },
  machinery: {
    context:
      'machine gear wheel motor engine pump shaft mechanic transmission belt brake oil',
    ambiguous:
      'bearing pitch ratio stroke seal clutch cam crank idle bore differential',
    specialist:
      'axle crankshaft sprocket piston spline flywheel camshaft bushing gearbox turbine',
  },
  structures: {
    context:
      'bridge building roof wall concrete steel floor tower engineer construction beam',
    ambiguous:
      'span load stress strain shear tension column compression footing',
    specialist: 'truss girder cantilever joist rebar lintel torsion',
  },
  carpentry: {
    context:
      'wood board saw nail screw cabinet door hammer carpenter timber plywood drill',
    ambiguous: 'joint grain plane stud brace trim router jig',
    specialist: 'kerf dado bevel tenon mortise dovetail chisel dowel awl',
  },
  plumbing: {
    context: 'pipe sink toilet drain shower leak plumber sewer hose',
    ambiguous: 'trap joint elbow vent tee fitting coupling valve',
    specialist: 'flange gasket siphon spigot sealant backflow cistern aerator',
  },
  metalworking: {
    context:
      'metal steel iron torch hammer drill copper welder forge welding brass',
    ambiguous: 'weld bead arc rod die cast temper flux quench billet',
    specialist: 'lathe alloy solder anneal slag burr braze ingot rivet mandrel',
  },
  ceramics: {
    context: 'clay pottery tile vase porcelain kiln potter ceramic',
    ambiguous: 'glaze slip bisque firing temper',
    specialist: 'earthenware stoneware vitrify kaolin raku grog',
  },
  masonry: {
    context: 'brick stone wall mason cement chimney concrete mortar tile',
    ambiguous: 'bond joint header pier grout coping adobe keystone',
    specialist: 'trowel stucco masonry lintel ashlar spandrel',
  },
  textiles: {
    context:
      'fabric cloth needle thread yarn sew stitch loom wool cotton seam quilt tailor satin knit',
    ambiguous: 'warp weave cast bias grain dart hem nap',
    specialist:
      'weft purl bobbin selvage crochet twill muslin damask serge skein selvedge',
  },
  baking: {
    context:
      'bread dough flour cake yeast oven bake butter baker pastry batter sugar loaf crumb',
    ambiguous: 'proof fold score starter peak glaze',
    specialist:
      'gluten leaven knead brioche fondant ganache meringue sourdough streusel',
  },
  cooking: {
    context:
      'cook chef recipe pan pot knife sauce broth soup meat vegetable kitchen whisk spatula roast',
    ambiguous: 'stock strain sear poach blanch mince simmer brine zest trim',
    specialist:
      'roux sauté saute braise julienne deglaze puree purée confit mirepoix chiffonade',
  },
  brewing: {
    context:
      'beer wine brew brewer brewery grape barrel yeast vineyard cider fermentation',
    ambiguous: 'mash hop malt vintage port tannin stout lees',
    specialist: 'wort lager pilsner carboy vintner ale',
  },
  sailing: {
    context:
      'boat ship sail sea wind deck sailor vessel yacht anchor ocean tide port',
    ambiguous: 'bow stern draft tack boom knot beam heel rig bearing',
    specialist:
      'keel jib mast rudder hull aft starboard leeward halyard mizzen tiller',
  },
  railways: {
    context:
      'train track rail station freight tunnel platform railway conductor engine',
    ambiguous: 'switch yard tie grade gauge signal coach siding ballast',
    specialist: 'locomotive bogie coupler semaphore derailment',
  },
  aviation: {
    context:
      'plane flight wing runway pilot airport jet aircraft helicopter landing cockpit',
    ambiguous: 'pitch roll bank stall lift drag trim flap thrust',
    specialist: 'yaw rudder aileron fuselage airspeed avionics altimeter',
  },
  chess: {
    context: 'chess pawn king queen rook bishop knight checkmate',
    ambiguous: 'mate fork pin rank file castle gambit stalemate endgame',
    specialist: 'zugzwang fianchetto castling kingside queenside',
  },
  cardGames: {
    context: 'card deck poker ace dealer spade blackjack rummy cribbage',
    ambiguous: 'flush straight fold blind bid trick dummy trump ante redouble',
    specialist: 'euchre canasta',
  },
  baseball: {
    context: 'baseball bat pitcher catcher glove inning batter stadium pitch',
    ambiguous: 'strike steal fly foul diamond plate mound bullpen slider',
    specialist: 'bunt outfield curveball shortstop fastball dugout infield',
  },
  football: {
    context: 'tackle quarterback touchdown linebacker kickoff receiver',
    ambiguous: 'snap rush screen safety pocket blitz fumble punt',
    specialist: 'scrimmage fullback tailback touchback',
  },
  golf: {
    context: 'golf golfer tee putt putter fairway',
    ambiguous:
      'par green rough iron chip slice hook stroke wedge eagle bunker birdie caddy',
    specialist: 'bogey caddie divot',
  },
  music: {
    context:
      'music song piano guitar drum tune singer band melody rhythm violin orchestra note',
    ambiguous: 'key scale chord flat sharp staff harmony pitch bass',
    specialist:
      'clef octave tempo treble arpeggio staccato vibrato timbre legato crescendo',
  },
  publishing: {
    context:
      'book author editor magazine newspaper article publisher manuscript chapter headline edition caption',
    ambiguous: 'proof draft galley imprint column sidebar blurb typescript',
    specialist:
      'byline masthead colophon endnote footnote errata bibliography foreword',
  },
  printing: {
    context:
      visualAssets +
      ' print paper page ink book font text press printer type letter alphabet typeface bold layout',
    ambiguous:
      'proof plate crop bleed trim slug gutter offset leading weight italic em sans',
    specialist:
      'kerning serif glyph halftone ligature typeset lithograph pica typesetting letterpress',
  },
  graphicDesign: {
    context:
      visualAssets + ' design logo screen layout drawing designer canvas',
    ambiguous: 'grid stroke layer mask contrast hue saturation gradient',
    specialist: 'pixel raster vector swatch opacity palette bitmap',
  },
  painting: {
    context:
      'paint brush canvas artist oil ink drawing pigment sketch pencil painter',
    ambiguous: 'wash ground glaze tint charcoal tempera pastel',
    specialist: 'gouache gesso impasto fresco stipple sfumato underpainting',
  },
  photography: {
    context:
      visualAssets + ' camera lens film light flash photographer focus zoom',
    ambiguous: 'exposure negative shutter filter focal',
    specialist: 'aperture tripod bokeh viewfinder telephoto darkroom autofocus',
  },
};

export type Subject = keyof typeof vocabulary;
type TermRole = 'context' | 'ambiguous' | 'specialist';

/** Extra words for each subject. Context and ambiguous words add no difficulty alone. */
export type DialectTerms = {
  readonly [S in Subject]?: { readonly [R in TermRole]?: readonly string[] };
};

/** Subject words and specialist terms, with any additions from one dialect. */
export function subjectTerms(dialect: DialectTerms = {}) {
  return (Object.keys(vocabulary) as Subject[]).map((subject) => {
    const terms = (role: TermRole) => [
      ...vocabulary[subject][role].split(' ').filter(Boolean),
      ...(dialect[subject]?.[role] ?? []),
    ];
    return {
      context: terms('context'),
      ambiguous: terms('ambiguous'),
      specialist: terms('specialist'),
    };
  });
}
