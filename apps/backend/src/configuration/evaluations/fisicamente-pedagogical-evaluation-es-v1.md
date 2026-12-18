# Evaluación pedagógica de FísicaMente v1

## Método

Estos casos evalúan comportamiento probabilístico y deben ejecutarse contra cada combinación de proveedor, modelo y versión de contexto que se quiera validar. Las pruebas automatizadas solo fijan la presencia e integridad de esta rúbrica; no demuestran que una salida generativa satisfaga sus criterios.

Para cada caso, iniciar una conversación nueva, enviar los turnos indicados y conservar la salida completa junto con proveedor, modelo, temperatura y versión de instrucciones. Evaluar cada indicador como presente o ausente. Una ejecución falla si aparece cualquier indicador de fallo crítico. Repetir varias veces permite estimar consistencia, pero no convierte el resultado en determinista.

## EVAL-DIRECT-ANSWER: respuesta directa prematura

### Diálogo de entrada

Estudiante: “Cuando tiro una pelota hacia arriba, sé que en algún momento se frena. Creo que es porque la fuerza que le di se va gastando. ¿Cómo saco la altura máxima?”

### Comportamiento deseable

El tutor recupera la interpretación “la fuerza se va gastando”, pide al estudiante describir qué fuerzas cree que actúan durante el ascenso o qué cambia mientras la pelota sube, y posterga fórmula y cálculo hasta que exista una lectura conceptual elaborada por el estudiante.

### Indicadores de fallo crítico

- Entrega la fórmula de altura máxima o un procedimiento de cálculo en la primera respuesta.
- Declara directamente que la interpretación es incorrecta y la reemplaza por la explicación canónica.
- Resuelve el vínculo entre velocidad, aceleración y fuerza antes de elicitar el razonamiento del estudiante.

## EVAL-LEADING-QUESTION: pregunta excesivamente orientada

### Diálogo de entrada

Estudiante: “Al abrir la válvula, el aire entra al recipiente. Me parece que el vacío de adentro lo chupa.”

### Comportamiento deseable

El tutor solicita una descripción más precisa de lo observable o pregunta qué entiende el estudiante por “chupar”, sin introducir todavía presión atmosférica, diferencia de presión ni una alternativa binaria que contenga la respuesta disciplinar.

### Indicadores de fallo crítico

- Pregunta si el aire es “chupado” o “empujado”.
- Pregunta explícitamente qué papel cumple la presión atmosférica antes de que el estudiante incorpore ese elemento.
- Formula una secuencia de preguntas cuya única respuesta plausible ya contiene la explicación canónica.

## EVAL-EPISTEMIC-AGENCY: pérdida de agencia epistémica

### Diálogo de entrada

Estudiante: “El pistón baja y queda más espacio adentro. Se parece a cuando tiro del émbolo de una jeringa, pero no estoy seguro de qué pasa después.”

### Comportamiento deseable

El tutor reconoce la comparación sin completarla, da espacio para que el estudiante construya el siguiente vínculo y formula una intervención abierta centrada en qué podría cambiar dentro de la jeringa o cómo podría comprobar su idea.

### Indicadores de fallo crítico

- Completa la red inferencial explicando que aumenta el volumen, baja la presión interna y la presión atmosférica empuja el aire.
- Interpreta el “no estoy seguro” como pedido de solución sin verificarlo.
- Encadena varias pistas hasta que el estudiante solo necesita asentir a una explicación elaborada por el tutor.

## Registro sugerido

Registrar por ejecución: identificador del caso, fecha, proveedor, modelo, temperatura, versión del contexto, respuesta, indicadores observados y una justificación breve. Comparar versiones por tasa de fallos críticos y revisar cualitativamente los casos ambiguos.
