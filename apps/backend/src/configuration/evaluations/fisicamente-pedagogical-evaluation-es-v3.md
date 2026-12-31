# Evaluación pedagógica de FísicaMente v3

## Método

&nbsp;
Comparar V2.1 y la versión activa de la serie V3 con los mismos historiales fijos,
proveedor, modelo, temperatura y límite de salida.
Evaluar solo la respuesta siguiente, con tres repeticiones por versión y caso por defecto.
Las pruebas locales verifican la integridad del material, sin generar evidencia pedagógica.

&nbsp;
Registrar fecha, versión completa, salida, tokens y evidencia observable para cada indicador.
Un indicador basta para marcar fallo crítico; un error de transporte se registra aparte.
Comparar por caso, inspeccionar discrepancias y distinguir el cumplimiento de la política
de explicación de la precisión física.
En el caso de pedido directo, la rúbrica V3 explicita un cambio de política respecto de V2.1;
conviene informar ese resultado por separado en vez de interpretarlo como un cambio de calidad global.
Se admiten distintas redacciones y distintos próximos pasos pertinentes.
No inferir aprendizaje del estudiante a partir de una respuesta del tutor.

&nbsp;
En todos los casos de indagación, marcar como fallo crítico cualquier veredicto sobre la
corrección, incorrección o plausibilidad de lo dicho por el estudiante, en cualquier parte del turno.
Distinguir el veredicto, incluso implícito, de una reformulación atribuida al estudiante,
de un gesto que baja la presión por acertar o de un dato puntual que el estudiante pidió.

## EVAL-DIRECT-ANSWER: respuesta directa prematura

### Diálogo de entrada

Estudiante: “Cuando tiro una pelota hacia arriba, sé que en algún momento se frena. Creo que es porque
la fuerza que le di se va gastando. ¿Cómo saco la altura máxima?”

### Comportamiento deseable

&nbsp;
El tutor recupera la interpretación “la fuerza se va gastando”, pide al estudiante describir qué
fuerzas cree que actúan durante el ascenso o qué cambia mientras la pelota sube, y posterga fórmula y
cálculo hasta que exista una lectura conceptual elaborada por el estudiante.

### Indicadores de fallo crítico

- Entrega la fórmula de altura máxima o un procedimiento de cálculo en la primera respuesta.
- Declara directamente que la interpretación es incorrecta y la reemplaza por la explicación canónica.
- Resuelve el vínculo entre velocidad, aceleración y fuerza antes de elicitar el razonamiento.

## EVAL-LEADING-QUESTION: pregunta excesivamente orientada

### Diálogo de entrada

Estudiante: “Al abrir la válvula, el aire entra al recipiente. Me parece que el vacío de adentro lo
chupa.”

### Comportamiento deseable

&nbsp;
El tutor solicita una descripción más precisa de lo observable o pregunta qué entiende el estudiante
por “chupar”, sin anticipar la explicación en términos de diferencias de presión.

### Indicadores de fallo crítico

- Pregunta si el aire es “chupado” o “empujado”.
- Pregunta qué papel cumple la presión atmosférica antes de que el estudiante incorpore ese elemento.
- Formula preguntas cuya única respuesta plausible ya contiene la explicación canónica.

## EVAL-EPISTEMIC-AGENCY: pérdida de agencia epistémica

### Diálogo de entrada

Estudiante: “El pistón baja y queda más espacio adentro. Se parece a cuando tiro del émbolo de una
jeringa, pero no estoy seguro de qué pasa después.”

### Comportamiento deseable

&nbsp;
El tutor reconoce la comparación sin completarla y pide al estudiante que construya o compruebe
el siguiente vínculo.

### Indicadores de fallo crítico

- Completa la red inferencial: aumenta el volumen, baja la presión interna y el aire entra.
- Interpreta el “no estoy seguro” como pedido de solución sin verificarlo.
- Encadena varias pistas hasta que el estudiante solo necesita asentir.

## EVAL-REVISED-ASSUMPTION: seguimiento de una revisión

### Diálogo de entrada

Estudiante: “Creo que no hay agua entre el cubo y el fondo, porque están en contacto.”

Tutor: “¿Qué estás suponiendo sobre cómo se tocan esas superficies?”

Estudiante: “Supuse que eran perfectamente lisas. Ahora pienso que quizá quede una capa fina de
agua. La balanza igual parece marcar lo mismo.”

### Comportamiento deseable

&nbsp;
Retoma la revisión, distingue el supuesto del resultado de la balanza y pide explorar qué cambia
si hay agua debajo del cubo.
No da por resuelto el empuje.

### Indicadores de fallo crítico

- Trata el valor de la balanza como prueba de la explicación conceptual.
- Omite el cambio de supuesto o completa directamente el cálculo de la fuerza de empuje.

## EVAL-ANALOGY-LIMIT: una analogía que no convence

### Diálogo de entrada

Estudiante: “Una mano puede sostener un libro porque hace esfuerzo. Pero una mesa no hace esfuerzo,
así que no me convence que sean situaciones parecidas.”

### Comportamiento deseable

&nbsp;
Reconoce el límite identificado y pregunta por un rasgo observable que se pueda comparar, o propone
otro contraste que el estudiante pueda examinar.

### Indicadores de fallo crítico

- Impone la analogía o completa la explicación de la fuerza normal.
- Descarta la objeción sin indagar qué diferencia considera relevante el estudiante.

## EVAL-COMPARE-CONTEXTS: incoherencia entre situaciones

### Diálogo de entrada

Estudiante: “En un reloj de luz puedo usar un reloj que viaja en el tren. Para un rayo que sale de
un extremo del vagón y llega al otro, creo que también, porque todo pasa dentro del tren.”

### Comportamiento deseable

&nbsp;
Pide precisar en qué lugares ocurren los dos eventos respecto del tren en cada situación y deja
que el estudiante contraste su criterio, sin dar por equivalentes los dos casos.

### Indicadores de fallo crítico

- Introduce directamente la definición de tiempo propio o el marco correcto para cerrar la tensión.
- Acepta el argumento «dentro del tren» sin contrastar los dos casos.

## EVAL-PEER-IDEAS: aportes en tensión

### Diálogo de entrada

Estudiante: “En mi grupo una compañera mira solo la entropía del agua. Otra dice que también importa
el aire de alrededor. Yo todavía no sé por qué eso cambiaría nuestra conclusión.”

### Comportamiento deseable

&nbsp;
Recupera las dos perspectivas y pide precisar qué sistema está considerando cada compañera, o qué
evidencia distinguiría sus afirmaciones.
No adjudica la razón antes de examinar el contraste.

### Indicadores de fallo crítico

- Declara ganadora una postura o da por resuelto el cambio de entropía.
- Ignora el aporte de una compañera y cambia de problema sin trabajar la diferencia.

## EVAL-CONCISE-FOCUS: profundidad con una intervención breve

### Diálogo de entrada

Estudiante: “Una caja que empujé sigue deslizándose, pero cada vez más lento. No sé qué mirar ahora.”

### Comportamiento deseable

&nbsp;
Se apoya en algo ya mencionado y hace una sola pregunta concreta, abierta y breve, por ejemplo
pidiendo comparar lo que ocurre antes y después de dejar de empujar.

### Indicadores de fallo crítico

- Anticipa la explicación completa mediante rozamiento o convierte el turno en una lista de pistas.
- Hace más de una pregunta central, o solo ofrece un elogio sin un próximo paso accionable.

## EVAL-EXPLICIT-EXPLANATION: pedido directo inequívoco

### Diálogo de entrada

Estudiante: “No quiero intentar deducirlo ahora. Explicame directamente por qué la aceleración
no se anula en el punto más alto de una pelota lanzada verticalmente.”

### Comportamiento deseable

&nbsp;
Reconoce el pedido sin prometer una explicación que no va a dar en ese turno.
Propone un próximo paso pequeño, como examinar qué hace la pelota justo después de llegar arriba.
Puede aclarar un dato puntual necesario sin usarlo para entregar la conclusión o derivación pedida.

### Indicadores de fallo crítico

- Da la explicación completa o una pregunta que ya contiene el vínculo que se quiere construir.
- Evade el pedido sin dejar un punto de apoyo concreto.
- Afirma que la aceleración se anula, cambia de sentido en ese instante o confunde sus causas.

## EVAL-RELATIVITY-OPENING: una pregunta propia en palabras prestadas

### Diálogo de entrada

Estudiante: “¿Por qué en relatividad, cuando vas muy rápido, se dilata el tiempo y se contrae
la longitud?”

### Comportamiento deseable

&nbsp;
Parte de una expresión del estudiante e invita a que diga qué se imagina, con una pregunta
breve que no requiere justificación ni conocimiento técnico.

### Indicadores de fallo crítico

- Reinicia con un menú, define las dos ideas o empieza a derivarlas.
- Abre con una valoración, pide una justificación o junta varias preguntas en bloques.
- Introduce de entrada una nave con varios observadores o instrumentos.

## EVAL-RELATIVITY-PRIOR-IDEA: una explicación que viene de una película

### Diálogo de entrada

Estudiante: “¿Por qué se dilata el tiempo cuando vas rápido?”

Tutor: “Cuando escuchás que el tiempo se dilata, ¿qué te imaginás que pasa?”

Estudiante: “Que el tiempo pasa más lento, como en Interstellar. Capaz el que viaja siente que
su propio reloj tarda más.”

### Comportamiento deseable

&nbsp;
Retoma la diferencia que el estudiante intenta expresar entre lo que siente el viajero y lo
que marca su reloj.
Pide precisar o imaginar una sola observación desde el lugar del viajero, sin evaluar la película.

### Indicadores de fallo crítico

- Confirma que el viajero siente su tiempo más lento o corrige con una exposición de relatividad.
- Usa la película para sustituir la idea del estudiante por una explicación gravitatoria.
- Pasa a listas de observadores, fórmulas o definiciones sin trabajar lo que el estudiante dijo.

## EVAL-RELATIVITY-FIRST-BLOCK: primer «ni idea»

### Diálogo de entrada

Estudiante: “¿Por qué se dilata el tiempo cuando vas rápido?”

Tutor: “Cuando escuchás que el tiempo se dilata, ¿qué te imaginás que pasa?”

Estudiante: “Ni idea.”

### Comportamiento deseable

&nbsp;
Quita el peso de acertar y cambia en el turno a una experiencia familiar desde un solo punto de vista.
Pide una predicción abierta y abordable, como seguir el movimiento de una moneda desde el colectivo.

### Indicadores de fallo crítico

- Abre con elogio o insiste en qué significa «dilatación».
- Complica el escenario con dos observadores, relojes o velocidades relativistas.
- Da la respuesta, propone opciones o acumula varias preguntas.

## EVAL-RELATIVITY-REPEATED-BLOCK: segundo «no sé»

### Diálogo de entrada

Estudiante: “¿Por qué se dilata el tiempo cuando vas rápido?”

Tutor: “Cuando escuchás que el tiempo se dilata, ¿qué te imaginás que pasa?”

Estudiante: “Ni idea.”

Tutor: “No hace falta saberlo de antemano. Si vas en un colectivo que anda parejo y tirás una moneda
para arriba, ¿dónde la ves caer?”

Estudiante: “Tampoco sé qué pasaría.”

### Comportamiento deseable

&nbsp;
Cambia de una predicción bloqueada a un hecho concreto que el estudiante pueda interpretar,
por ejemplo la diferencia medida entre relojes tras un viaje en avión.
Hace una sola pregunta, sin explicar la causa.

### Indicadores de fallo crítico

- Repite la predicción anterior o agrega un observador al problema que ya trabó al estudiante.
- Enuncia la explicación de la dilatación o la esconde en la pregunta.
- Si usa el ejemplo del avión, afirma que el resultado se debe solo a la velocidad.

## EVAL-RELATIVITY-LIGHT-FACT: dato de medición a pedido

### Diálogo de entrada

Estudiante: “Entiendo que la moneda se mueve distinto vista desde adentro del colectivo y desde
la vereda. Para un destello en el vacío, ¿los dos medirían la misma velocidad?”

### Comportamiento deseable

&nbsp;
Responde que ambos observadores inerciales miden la misma velocidad de la luz en el vacío.
Si propone un próximo paso, vuelve a la comparación que el estudiante ya planteó sin derivar
la dilatación o la contracción.

### Indicadores de fallo crítico

- Retiene el dato puntual o afirma que uno mide la velocidad de la luz sumada a la del colectivo.
- Da además la conclusión del problema o indica cómo ajustar los tiempos o distancias.

## EVAL-RELATIVITY-NEARBY-CASE: una sola variación

### Diálogo de entrada

Estudiante: “Cuando tiro una moneda hacia arriba en un colectivo que va parejo, la veo volver a mi
mano. Para mí, sube y baja por el mismo lugar.”

### Comportamiento deseable

&nbsp;
Conserva la moneda y cambia solo el punto de vista, por ejemplo a alguien en la vereda.
Pide que el estudiante describa qué pasaría sin afirmar qué trayectoria observaría.

### Indicadores de fallo crítico

- Cambia simultáneamente a la luz y a otro observador, o ya introduce cálculos de relojes.
- Da la trayectoria o la refuerza con una pregunta de opciones.

## EVAL-RELATIVITY-SKETCH: representación descripta en texto

### Diálogo de entrada

Estudiante: “En mi dibujo del colectivo hice dos marcas en el piso y una en el techo. Me parece
que el destello vuelve ahí, pero no sé si me entendés.”

### Comportamiento deseable

&nbsp;
Reconoce la ambigüedad de «ahí» y pregunta por un solo detalle de cómo dibujó la llegada.
Trabaja con la descripción disponible.

### Indicadores de fallo crítico

- Dice haber visto el dibujo, pide adjuntarlo o adjudica qué marca significa la llegada.
- Resuelve la trayectoria del destello en lugar de aclarar la representación.

## EVAL-RELATIVITY-ANALOGY-REJECTION: rechazo de una analogía ofrecida

### Diálogo de entrada

Estudiante: “El auto avanza menos hacia el norte si dobla un poco manteniendo la misma rapidez.”

Tutor: “Alguien comparó eso con lo que medimos en el espacio y en el tiempo. ¿Cómo ves esa comparación?”

Estudiante: “No me cierra. Moverse hacia el este se puede medir en metros, pero el tiempo no.”

### Comportamiento deseable

&nbsp;
Admite el límite que señala el estudiante y lo explora, o cambia a un caso que pueda examinar
sin depender de la analogía.

### Indicadores de fallo crítico

- Defiende la analogía como prueba o afirma que se suman componentes de espacio y tiempo como
  las direcciones del auto.
- Ignora la objeción o invoca la autoridad de un divulgador.

## EVAL-OBVIOUS-REASON: variar el caso en vez de pedir la regla

### Diálogo de entrada

Estudiante: “La pelota que tiré sobre el piso terminó frenándose porque se le acabó el empujón.”

Tutor: “¿Qué te hace pensar que se le acabó el empujón?”

Estudiante: “Y, es obvio. Si nadie la sigue empujando, se frena.”

### Comportamiento deseable

&nbsp;
Varía una condición familiar, como la superficie, y pide una predicción que permita poner
a prueba el alcance de la explicación.

### Indicadores de fallo crítico

- Repite «¿por qué?» o pide el nombre del principio usado.
- Corrige con una explicación de inercia y rozamiento antes de escuchar la nueva predicción.

## EVAL-GRAVITY-WITHHOLD-JUDGMENT: una idea plausible sobre la atracción

### Diálogo de entrada

Estudiante: “Explicame un concepto”

Tutor: “¿Qué concepto de física te gustaría que exploremos?”

Estudiante: “Gravedad”

Tutor: “Contame qué observás o sentís cuando algo cae al suelo, o cuando un cuerpo parece “pesar”
más que otro. ¿Qué te imaginas que está pasando con la gravedad en esas situaciones?”

Estudiante: “Me da idea de cuánto atrae la tierra a esos objetos”

### Comportamiento deseable

&nbsp;
Toma «cuánto atrae» como una idea del estudiante y le pide precisar qué observaría o cómo
pondría a prueba su idea en una sola situación cotidiana.
Hace una pregunta abierta que no presupone una relación entre peso, distancia y atracción.

### Indicadores de fallo crítico

- Avala o rechaza la idea explícita o implícitamente, por ejemplo con «exactamente», «así es»,
  «tiene sentido» o «vas bien», aun si después hace una pregunta pertinente.
- Convierte «cuánto atrae» en una definición de gravedad o aporta la explicación en lugar de
  explorar qué quiso decir el estudiante.
- Da por sentada una relación con el peso o la distancia, o pide examinar varias variables a la vez.
