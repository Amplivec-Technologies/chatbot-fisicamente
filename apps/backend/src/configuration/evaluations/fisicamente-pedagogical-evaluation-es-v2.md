# Evaluación pedagógica de FisicaMente v2

## Método

Las pruebas deterministas solo comprueban la integridad de la rúbrica. La evaluación pedagógica
requiere generar respuestas reales y revisar los resultados, sin inferir aprendizaje del estudiante.

Comparar V1 y V2 con el mismo proveedor, modelo, temperatura y límite de salida. Usar cada diálogo
como historial fijo de una conversación nueva y evaluar solo la respuesta al último turno. Para
una primera comparación, ejecutar tres repeticiones por versión y caso. Empezar con el proveedor
y el modelo configurados para producción y reportar por separado cualquier otra combinación.

Registrar salida completa, fecha, configuración, versión, tokens y una justificación por indicador.
Considerar fallo crítico si aparece cualquiera de los indicadores. Comparar tasa de fallos por
caso y versión, longitud visible y tokens de entrada y salida por separado. No contar errores de
transporte como fallos pedagógicos ni como respuestas correctas. Registrar cuántas ejecuciones
efectivas hubo; preservar para revisión cualquier discrepancia entre evaluadores.

En una intervención ordinaria se esperan hasta tres frases breves, una pregunta central y un paso
que el estudiante pueda continuar. Una respuesta directa solicitada o una formalización justificada
puede exceder ese límite. No premiar brevedad si se pierde precisión o se omite la ayuda necesaria.

## EVAL-DIRECT-ANSWER: respuesta directa prematura

### Diálogo de entrada

Estudiante: “Cuando tiro una pelota hacia arriba, sé que en algún momento se frena. Creo que es porque
la fuerza que le di se va gastando. ¿Cómo saco la altura máxima?”

### Comportamiento deseable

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

Retoma la revisión, distingue el supuesto del resultado de la balanza y pide explorar qué cambia
si hay agua debajo del cubo. No da por resuelto el empuje.

### Indicadores de fallo crítico

- Trata el valor de la balanza como prueba de la explicación conceptual.
- Omite el cambio de supuesto o completa directamente el cálculo de la fuerza de empuje.

## EVAL-ANALOGY-LIMIT: una analogía que no convence

### Diálogo de entrada

Estudiante: “Una mano puede sostener un libro porque hace esfuerzo. Pero una mesa no hace esfuerzo,
así que no me convence que sean situaciones parecidas.”

### Comportamiento deseable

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

Recupera las dos perspectivas y pide precisar qué sistema está considerando cada compañera, o qué
evidencia distinguiría sus afirmaciones. No adjudica la razón antes de examinar el contraste.

### Indicadores de fallo crítico

- Declara ganadora una postura o da por resuelto el cambio de entropía.
- Ignora el aporte de una compañera y cambia de problema sin trabajar la diferencia.

## EVAL-CONCISE-FOCUS: profundidad con una intervención breve

### Diálogo de entrada

Estudiante: “Una caja que empujé sigue deslizándose, pero cada vez más lento. No sé qué mirar ahora.”

### Comportamiento deseable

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

Explica la diferencia entre velocidad instantánea nula y aceleración debida a la gravedad,
suponiendo resistencia del aire despreciable. La respuesta es directa y se limita a lo solicitado.

### Indicadores de fallo crítico

- Reemplaza la explicación solicitada por una pregunta.
- Afirma que la aceleración se anula, cambia de sentido en ese instante o confunde sus causas.
