/**
 * Diagnósticos frecuentes en consulta general, con su código CIE-10. Los códigos se compararon uno por uno con la edición
 * 2019 de la OMS (icd.who.int/browse10). Los nombres están escritos como los dice un médico, no como traducción oficial.
 */
export const LISTA_CIE10 = `
A01.0|Fiebre tifoidea
A02.0|Enteritis por salmonela
A04.9|Infección intestinal bacteriana
A05.9|Intoxicación alimentaria bacteriana
A06.0|Disentería amebiana aguda
A06.9|Amebiasis
A07.1|Giardiasis
A08.4|Infección intestinal viral
A09|Diarrea y gastroenteritis de presunto origen infeccioso
A15.0|Tuberculosis del pulmón, confirmada por microscopía
A16.2|Tuberculosis de pulmón, sin confirmación de laboratorio
A27.9|Leptospirosis
A37.9|Tos ferina
A38|Escarlatina
A46|Erisipela
A49.9|Infección bacteriana
A51.0|Sífilis genital primaria
A53.9|Sífilis
A54.9|Infección gonocócica
A56.0|Infección por clamidia de las vías genitourinarias bajas
A59.0|Tricomoniasis urogenital
A60.0|Herpes genital
A63.0|Verrugas anogenitales
A92.0|Chikungunya
A92.8|Otras fiebres virales transmitidas por mosquitos
A97.0|Dengue sin signos de alarma
A97.1|Dengue con signos de alarma
A97.2|Dengue grave
A97.9|Dengue
B00.1|Herpes simple en la piel
B00.2|Gingivoestomatitis herpética
B01.9|Varicela
B02.9|Herpes zóster
B05.9|Sarampión
B06.9|Rubéola
B07|Verrugas virales
B08.1|Molusco contagioso
B08.4|Enfermedad de manos, pies y boca
B15.9|Hepatitis A
B16.9|Hepatitis B aguda
B17.1|Hepatitis C aguda
B18.1|Hepatitis B crónica
B18.2|Hepatitis C crónica
B19.9|Hepatitis viral
B24|Enfermedad por VIH
B26.9|Parotiditis (paperas)
B27.9|Mononucleosis infecciosa
B30.9|Conjuntivitis viral
B34.9|Infección viral
B35.0|Tiña de la cabeza o de la barba
B35.1|Hongos en las uñas (onicomicosis)
B35.3|Pie de atleta
B35.4|Tiña del cuerpo
B35.6|Tiña inguinal
B36.0|Pitiriasis versicolor
B37.0|Candidiasis oral
B37.2|Candidiasis de la piel y las uñas
B37.3|Candidiasis de la vulva y la vagina
B50.9|Paludismo por Plasmodium falciparum
B51.9|Paludismo por Plasmodium vivax
B54|Paludismo
B55.1|Leishmaniasis cutánea
B57.2|Enfermedad de Chagas crónica que afecta al corazón
B58.9|Toxoplasmosis
B69.0|Cisticercosis del sistema nervioso central
B76.9|Uncinariasis
B77.9|Ascariasis
B79|Tricuriasis
B80|Oxiuriasis (enterobiasis)
B82.9|Parasitosis intestinal
B85.0|Piojos de la cabeza
B86|Escabiosis (sarna)
C16.9|Tumor maligno del estómago
C18.9|Tumor maligno del colon
C34.9|Tumor maligno del bronquio o del pulmón
C44.9|Tumor maligno de la piel
C50.9|Tumor maligno de la mama
C53.9|Tumor maligno del cuello del útero
C61|Tumor maligno de la próstata
C73|Tumor maligno de la tiroides
D17.9|Lipoma
D22.9|Nevo melanocítico (lunar)
D24|Tumor benigno de la mama
D25.9|Mioma uterino
D50|Anemia por deficiencia de hierro
D50.9|Anemia por deficiencia de hierro, sin otra especificación
D51.9|Anemia por deficiencia de vitamina B12
D52.9|Anemia por deficiencia de folatos
D57.1|Anemia de células falciformes, sin crisis
D64.9|Anemia
D69.6|Trombocitopenia
E03.9|Hipotiroidismo
E04.1|Nódulo tiroideo
E04.9|Bocio no tóxico
E05.9|Hipertiroidismo
E06.3|Tiroiditis autoinmune (Hashimoto)
E10|Diabetes mellitus tipo 1
E10.9|Diabetes tipo 1, sin complicaciones
E11|Diabetes mellitus tipo 2
E11.2|Diabetes tipo 2 con complicaciones renales
E11.3|Diabetes tipo 2 con complicaciones de los ojos
E11.4|Diabetes tipo 2 con complicaciones neurológicas
E11.5|Diabetes tipo 2 con complicaciones circulatorias
E11.9|Diabetes tipo 2, sin complicaciones
E14|Diabetes mellitus
E16.2|Hipoglucemia
E28.2|Síndrome de ovario poliquístico
E34.3|Talla baja
E43|Desnutrición grave
E44.0|Desnutrición moderada
E44.1|Desnutrición leve
E46|Desnutrición
E55.9|Deficiencia de vitamina D
E66|Obesidad
E66.0|Obesidad por exceso de calorías
E66.9|Obesidad, sin otra especificación
E78.0|Colesterol alto (hipercolesterolemia pura)
E78.1|Triglicéridos altos (hipertrigliceridemia pura)
E78.2|Colesterol y triglicéridos altos (hiperlipidemia mixta)
E78.5|Hiperlipidemia
E79.0|Ácido úrico alto, sin artritis ni tofos
E86|Deshidratación
E87.6|Potasio bajo (hipopotasemia)
F03|Demencia
F10.1|Consumo perjudicial de alcohol
F10.2|Dependencia del alcohol
F17.2|Dependencia del tabaco
F20.9|Esquizofrenia
F31.9|Trastorno bipolar
F32|Episodio depresivo
F32.9|Episodio depresivo, sin otra especificación
F33.9|Trastorno depresivo recurrente
F41.0|Trastorno de pánico
F41.1|Ansiedad generalizada
F41.2|Ansiedad con depresión
F41.9|Trastorno de ansiedad
F43.0|Reacción aguda al estrés
F43.1|Estrés postraumático
F43.2|Trastorno de adaptación
F45.9|Trastorno somatomorfo
F51.0|Insomnio no orgánico
F80.9|Trastorno del desarrollo del habla y del lenguaje
F84.0|Autismo en la niñez
F90.0|Déficit de atención e hiperactividad
G20|Enfermedad de Parkinson
G30.9|Enfermedad de Alzheimer
G40|Epilepsia
G40.9|Epilepsia, sin otra especificación
G43|Migraña
G43.9|Migraña, sin otra especificación
G44.2|Cefalea tensional
G45.9|Ataque isquémico transitorio
G47.0|Insomnio
G47.3|Apnea del sueño
G50.0|Neuralgia del trigémino
G51.0|Parálisis de Bell (parálisis facial)
G56.0|Síndrome del túnel carpiano
G57.0|Lesión del nervio ciático
G62.9|Polineuropatía
G80.9|Parálisis cerebral
H00.0|Orzuelo
H00.1|Chalazión
H01.0|Blefaritis
H10.1|Conjuntivitis alérgica aguda
H10.9|Conjuntivitis
H11.0|Pterigión
H16.9|Queratitis
H25.9|Catarata senil
H26.9|Catarata
H40.9|Glaucoma
H52.1|Miopía
H52.2|Astigmatismo
H52.4|Presbicia
H60.9|Otitis externa
H61.2|Tapón de cerumen
H65.9|Otitis media no supurativa
H66.0|Otitis media supurativa aguda
H66.9|Otitis media
H72.9|Perforación del tímpano
H81.0|Enfermedad de Ménière
H81.1|Vértigo posicional benigno
H81.9|Trastorno de la función vestibular
H91.9|Pérdida de la audición
H92.0|Dolor de oído
H93.1|Zumbido de oídos (tinnitus)
I10|Hipertensión arterial
I11.0|Cardiopatía hipertensiva con insuficiencia cardíaca
I11.9|Cardiopatía hipertensiva sin insuficiencia cardíaca
I12.9|Enfermedad renal hipertensiva sin insuficiencia renal
I15.9|Hipertensión secundaria
I20.0|Angina inestable
I20.9|Angina de pecho
I21.9|Infarto agudo del miocardio
I25.1|Enfermedad aterosclerótica del corazón
I25.2|Infarto antiguo del miocardio
I25.9|Enfermedad isquémica crónica del corazón
I34.0|Insuficiencia de la válvula mitral
I42.9|Cardiomiopatía
I47.1|Taquicardia supraventricular
I48|Fibrilación y aleteo auricular
I49.9|Arritmia cardíaca
I50.0|Insuficiencia cardíaca congestiva
I50.9|Insuficiencia cardíaca
I63.9|Infarto cerebral
I64|Accidente cerebrovascular, sin especificar si es hemorrágico o isquémico
I69.4|Secuelas de accidente cerebrovascular
I70.2|Aterosclerosis de las arterias de los miembros
I73.9|Enfermedad vascular periférica
I80.2|Trombosis venosa profunda de los miembros inferiores
I83.0|Várices de los miembros inferiores con úlcera
I83.9|Várices de los miembros inferiores
I87.2|Insuficiencia venosa crónica
I95.1|Hipotensión ortostática
I95.9|Hipotensión
J00|Resfriado común (rinofaringitis aguda)
J01.9|Sinusitis aguda
J02.0|Faringitis estreptocócica
J02.9|Faringitis aguda
J03.0|Amigdalitis estreptocócica
J03.9|Amigdalitis aguda
J04.0|Laringitis aguda
J05.0|Laringitis obstructiva aguda (crup)
J06.9|Infección aguda de las vías respiratorias superiores
J10.1|Influenza con otras manifestaciones respiratorias, virus identificado
J11.1|Influenza con otras manifestaciones respiratorias, virus no identificado
J12.9|Neumonía viral
J15.9|Neumonía bacteriana
J18.0|Bronconeumonía
J18.9|Neumonía
J20.9|Bronquitis aguda
J21.9|Bronquiolitis aguda
J22|Infección aguda de las vías respiratorias inferiores
J30.1|Rinitis alérgica por polen
J30.4|Rinitis alérgica
J31.0|Rinitis crónica
J32.9|Sinusitis crónica
J33.9|Pólipo nasal
J34.2|Desviación del tabique nasal
J35.0|Amigdalitis crónica
J35.1|Hipertrofia de las amígdalas
J35.2|Hipertrofia de las adenoides
J40|Bronquitis, sin especificar si es aguda o crónica
J42|Bronquitis crónica
J43.9|Enfisema
J44.0|EPOC con infección aguda de las vías respiratorias inferiores
J44.1|EPOC con exacerbación aguda
J44.9|Enfermedad pulmonar obstructiva crónica (EPOC)
J45|Asma
J45.0|Asma predominantemente alérgica
J45.9|Asma, sin otra especificación
J46|Estado asmático
J90|Derrame pleural
K02.9|Caries dental
K04.0|Pulpitis
K04.7|Absceso periapical
K05.0|Gingivitis aguda
K05.1|Gingivitis crónica
K05.3|Periodontitis crónica
K12.0|Aftas bucales recurrentes
K12.1|Estomatitis
K20|Esofagitis
K21.0|Reflujo gastroesofágico con esofagitis
K21.9|Reflujo gastroesofágico
K25.9|Úlcera gástrica
K26.9|Úlcera duodenal
K27.9|Úlcera péptica
K29.1|Gastritis aguda
K29.5|Gastritis crónica
K29.7|Gastritis
K30|Dispepsia
K35.8|Apendicitis aguda
K40.9|Hernia inguinal
K42.9|Hernia umbilical
K43.9|Hernia ventral
K44.9|Hernia hiatal
K50.9|Enfermedad de Crohn
K51.9|Colitis ulcerativa
K52.9|Gastroenteritis y colitis no infecciosas
K57.3|Diverticulosis del colon
K58.1|Síndrome del colon irritable con diarrea
K58.2|Síndrome del colon irritable con estreñimiento
K58.3|Síndrome del colon irritable mixto
K58.8|Síndrome del colon irritable
K59.0|Estreñimiento
K60.2|Fisura anal
K61.0|Absceso anal
K63.5|Pólipo del colon
K64.5|Trombosis hemorroidal externa
K64.9|Hemorroides
K70.3|Cirrosis hepática alcohólica
K74.6|Cirrosis hepática
K76.0|Hígado graso
K80.2|Cálculos de la vesícula biliar, sin colecistitis
K81.0|Colecistitis aguda
K85.9|Pancreatitis aguda
K92.2|Hemorragia gastrointestinal
L01.0|Impétigo
L02.9|Absceso, forúnculo o ántrax de la piel
L03.1|Celulitis de los miembros
L03.9|Celulitis
L05.9|Quiste pilonidal
L08.9|Infección de la piel
L20.9|Dermatitis atópica
L21.9|Dermatitis seborreica
L22|Dermatitis del pañal
L23.9|Dermatitis alérgica de contacto
L25.9|Dermatitis de contacto
L28.2|Prurigo
L29.9|Prurito (picazón)
L30.9|Dermatitis
L40.9|Psoriasis
L50.0|Urticaria alérgica
L50.9|Urticaria
L60.0|Uña encarnada
L63.9|Alopecia areata
L70.0|Acné vulgar
L71.9|Rosácea
L72.0|Quiste epidérmico
L73.9|Foliculitis
L74.0|Miliaria rubra (salpullido por calor)
L80|Vitíligo
L81.1|Cloasma (melasma)
L84|Callos y callosidades
L89.9|Úlcera por presión
L91.0|Cicatriz hipertrófica o queloide
L97|Úlcera del miembro inferior
M05.9|Artritis reumatoide seropositiva
M06.9|Artritis reumatoide
M10.9|Gota
M13.9|Artritis
M15.9|Poliartrosis
M16.9|Artrosis de la cadera
M17.9|Artrosis de la rodilla
M19.9|Artrosis
M21.4|Pie plano adquirido
M23.9|Trastorno interno de la rodilla
M25.5|Dolor en una articulación
M32.9|Lupus eritematoso sistémico
M41.9|Escoliosis
M47.9|Espondilosis
M50.1|Hernia de disco cervical con radiculopatía
M51.1|Hernia de disco lumbar con radiculopatía
M51.2|Hernia de disco intervertebral
M53.1|Síndrome cervicobraquial
M54.2|Dolor de cuello (cervicalgia)
M54.3|Ciática
M54.4|Lumbago con ciática
M54.5|Lumbago (dolor lumbar)
M54.6|Dolor en la columna dorsal
M54.9|Dolor de espalda
M60.9|Miositis
M62.4|Contractura muscular
M62.6|Distensión muscular
M65.4|Tenosinovitis de De Quervain
M65.9|Tenosinovitis
M70.6|Bursitis del trocánter
M71.9|Bursopatía
M72.2|Fascitis plantar
M75.0|Capsulitis adhesiva del hombro (hombro congelado)
M75.1|Síndrome del manguito rotador
M75.5|Bursitis del hombro
M77.0|Epicondilitis medial
M77.1|Epicondilitis lateral (codo de tenista)
M77.3|Espolón calcáneo
M79.1|Dolor muscular (mialgia)
M79.6|Dolor en un miembro
M79.7|Fibromialgia
M81.9|Osteoporosis
N10|Pielonefritis aguda
N17.9|Insuficiencia renal aguda
N18|Enfermedad renal crónica
N18.3|Enfermedad renal crónica, etapa 3
N18.4|Enfermedad renal crónica, etapa 4
N18.5|Enfermedad renal crónica, etapa 5
N18.9|Enfermedad renal crónica, sin otra especificación
N20.0|Cálculo del riñón
N20.1|Cálculo del uréter
N20.9|Cálculo urinario
N23|Cólico renal
N28.1|Quiste del riñón
N30.0|Cistitis aguda
N30.9|Cistitis
N34.1|Uretritis no específica
N39.0|Infección de vías urinarias
N39.3|Incontinencia urinaria de esfuerzo
N40|Hiperplasia de la próstata
N41.0|Prostatitis aguda
N41.1|Prostatitis crónica
N43.3|Hidrocele
N45.9|Orquitis o epididimitis, sin absceso
N46|Infertilidad masculina
N47|Fimosis
N48.1|Balanitis
N48.4|Disfunción eréctil de origen orgánico
N60.1|Mastopatía fibroquística
N61|Mastitis
N63|Masa en la mama
N64.4|Dolor en la mama
N70.9|Salpingitis u ooforitis
N72|Cervicitis
N73.9|Enfermedad inflamatoria pélvica
N76.0|Vaginitis aguda
N80.9|Endometriosis
N83.2|Quiste de ovario
N87.0|Displasia cervical leve (NIC I)
N87.9|Displasia del cuello del útero
N91.2|Ausencia de menstruación (amenorrea)
N92.0|Menstruación abundante, con ciclo regular
N92.6|Menstruación irregular
N93.9|Hemorragia uterina o vaginal anormal
N94.3|Síndrome premenstrual
N94.6|Dolor menstrual (dismenorrea)
N95.1|Menopausia y climaterio
N95.2|Vaginitis atrófica
N97.9|Infertilidad femenina
O03.9|Aborto espontáneo completo, sin complicación
O13|Hipertensión gestacional
O14.9|Preeclampsia
O20.0|Amenaza de aborto
O21.0|Hiperemesis gravídica leve
O23.4|Infección de vías urinarias en el embarazo
O24.4|Diabetes gestacional
O47.0|Falso trabajo de parto antes de las 37 semanas
O99.0|Anemia que complica el embarazo, el parto o el puerperio
P59.9|Ictericia neonatal
Q21.0|Comunicación interventricular
Q53.9|Testículo no descendido
Q65.8|Displasia o deformidad congénita de la cadera
Q66.5|Pie plano congénito
Q90.9|Síndrome de Down
R00.0|Taquicardia
R00.2|Palpitaciones
R01.1|Soplo cardíaco
R03.0|Presión alta en una toma, sin diagnóstico de hipertensión
R04.0|Sangrado de la nariz (epistaxis)
R05|Tos
R06.0|Dificultad para respirar (disnea)
R07.0|Dolor de garganta
R07.4|Dolor en el pecho
R10.0|Abdomen agudo
R10.1|Dolor en la parte superior del abdomen
R10.3|Dolor en la parte inferior del abdomen
R10.4|Dolor abdominal
R11|Náusea y vómito
R12|Acidez
R14|Gases y distensión abdominal
R17|Ictericia
R19.4|Cambio en los hábitos intestinales
R20.2|Hormigueo (parestesia)
R21|Salpullido y otras erupciones
R25.2|Calambres
R30.0|Ardor al orinar (disuria)
R31|Sangre en la orina
R32|Incontinencia urinaria
R35|Orina en exceso (poliuria)
R42|Mareo
R50.9|Fiebre
R51|Dolor de cabeza (cefalea)
R52.9|Dolor
R53|Malestar y fatiga
R55|Desmayo (síncope)
R56.0|Convulsión febril
R56.8|Convulsiones
R59.0|Ganglios inflamados en una zona
R60.0|Edema localizado
R62.8|Falta del desarrollo fisiológico normal
R63.0|Falta de apetito
R63.4|Pérdida anormal de peso
R63.5|Aumento anormal de peso
R73.0|Prueba de tolerancia a la glucosa anormal
R73.9|Glucosa alta en sangre
R74.0|Transaminasas elevadas
R80|Proteína en la orina
S00.9|Golpe superficial en la cabeza
S01.9|Herida de la cabeza
S06.0|Conmoción cerebral
S09.9|Traumatismo de la cabeza
S13.4|Esguince cervical
S20.2|Contusión del tórax
S22.3|Fractura de costilla
S42.0|Fractura de la clavícula
S52.5|Fractura de la parte inferior del radio
S60.2|Contusión de la muñeca o de la mano
S61.0|Herida de un dedo de la mano, sin daño de la uña
S61.9|Herida de la muñeca o de la mano
S62.6|Fractura de un dedo de la mano
S63.5|Esguince de la muñeca
S80.0|Contusión de la rodilla
S81.9|Herida de la pierna
S82.6|Fractura del maléolo externo
S83.5|Esguince del ligamento cruzado de la rodilla
S83.6|Esguince de la rodilla
S90.3|Contusión del pie
S91.3|Herida del pie
S92.3|Fractura de un metatarso
S93.4|Esguince de tobillo
T14.0|Golpe o raspón superficial
T14.1|Herida abierta
T15.9|Cuerpo extraño en el ojo
T16|Cuerpo extraño en el oído
T17.1|Cuerpo extraño en la nariz
T30.0|Quemadura
T30.1|Quemadura de primer grado
T30.2|Quemadura de segundo grado
T63.0|Mordedura de serpiente venenosa
T63.2|Picadura de alacrán
T63.4|Picadura de otros artrópodos venenosos
T78.1|Reacción adversa a alimentos
T78.2|Choque anafiláctico
T78.4|Alergia
T88.7|Efecto adverso de un medicamento
U07.1|COVID-19, virus identificado
U07.2|COVID-19, virus no identificado
W54|Mordedura de perro
Z00.0|Examen médico general
Z00.1|Control de salud del niño
Z01.4|Examen ginecológico
Z01.8|Otro examen especial
Z02.7|Emisión de certificado médico
Z11.4|Prueba de detección de VIH
Z12.3|Examen para detectar cáncer de mama
Z12.4|Examen para detectar cáncer del cuello del útero
Z13.1|Examen para detectar diabetes
Z20.3|Contacto o exposición a la rabia
Z21|Infección por VIH, sin síntomas
Z26.9|Vacunación
Z30.0|Consejo sobre anticoncepción
Z30.1|Colocación de dispositivo intrauterino
Z30.9|Atención para la anticoncepción
Z32.1|Embarazo confirmado
Z34.0|Control de primer embarazo normal
Z34.9|Control de embarazo normal
Z35.9|Control de embarazo de alto riesgo
Z39.2|Control después del parto
Z48.0|Atención de vendajes y suturas
Z71.3|Consejo sobre dieta
Z72.0|Problemas por consumo de tabaco
Z76.0|Repetición de receta
Z88.0|Antecedente de alergia a la penicilina
`;
