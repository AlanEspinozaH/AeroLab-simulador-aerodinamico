# Diseño y defensa de la PC4

## Alcance y pregunta
En dos jornadas, una sola camioneta procedural con tres tratamientos permite dedicar tiempo al experimento. La cabina blanca chata, la jaula azul y el voladizo están inspirados en las fotografías de la K2400. Todas las dimensiones del código son ilustrativas. La Nissan de capó largo correspondería a otra familia de geometría.

El MVP de exposición se acepta si A (vacía), B (carga alta) y C (la carga de B con cuña recta) comparten dominio, entrada, reloj y leyenda, funcionan en el navegador del aula y el equipo puede explicar de dónde sale cada color. Las letras siguen la consigna escrita. La primera etapa de depuración es el bloque aislado, accesible desde el selector. Los demás ensayos usan el mismo motor.

Hipótesis contrastable: una transición ascendente entre techo y carga modifica la dirección local de la velocidad. Comparar campos a igual instante y medir la diferencia en las celdas que son fluidas en ambos casos. Las fotografías motivan la geometría. Para estimar arrastre real harían falta condiciones y validación adicionales. Separar cualquier calculadora posterior de fuerza y potencia. Para valores externos fijos de densidad, área y coeficiente, duplicar la velocidad multiplica por cuatro la fuerza teórica y por ocho la potencia.

## Lectura del simulador original
El HTML de Ten Minute Physics une UI, dibujo Canvas, la clase Fluid y el estado global scene. En el túnel original setupScene(1) configura una entrada horizontal 2, gravedad nula, resolución vertical 100 e iteraciones 40. Los datos tienen una fila/columna fantasma por lado. El índice lineal es i*numY+j. No confundirlo con el de una textura organizada por filas.

| Arreglo | Posición MAC original para k=(i,j) | Significado |
|---|---|---|
| u | (i h, (j+½)h) | velocidad horizontal en la cara izquierda |
| v | ((i+½)h, j h) | velocidad vertical en la cara inferior |
| p | centro | acumulación de correcciones de presión de la proyección de este paso |
| m | centro | escalar advectado. Aire claro inicial 1. La aplicación muestra humo 1−m |
| s | centro | 0 sólido, 1 fluido |
| newU, newV, newM | igual que el campo respectivo | búferes de escritura durante la advección |

integrate aplica gravedad. solveIncompressibility reduce el balance de flujo saliente de cada celda repartiendo la corrección entre caras disponibles, con sobrerrelajación. extrapolate extiende componentes tangenciales al borde. advectVel y advectSmoke retroceden con la velocidad local y sampleField interpola bilinealmente con desplazamientos específicos por componente. El original proyecta antes de advectar velocidad. La adaptación proyecta después de esa advección para medir la divergencia del campo mostrado. Se eliminó la dependencia de scene, se usa relajación 1.85 y 32 barridos. Se preservó el aviso MIT.

setObstacle original limpia una zona interior y prescribe vx,vy en las cuatro caras incidentes de cada celda ocupada. Si se llama por separado por cada pieza se puede borrar la anterior. El prototipo construye toda la unión sobre una malla nueva al reiniciar. El sólido estacionario impone cero a la componente normal de cada cara incidente. Las condiciones de entrada y salida se construyen aparte.

## Dominio y condiciones
Dominio longitudinal de 16 × 8 m, celdas cuadradas de 0.1 m. El origen físico es la esquina inferior izquierda interior. El muestreo de Fluid recibe un desplazamiento de una celda por las fantasmas. El flujo empieza uniforme salvo en las caras bloqueadas. El primer paso proyecta esa condición inicial. Entrada prescrita a la izquierda, salida derecha abierta siguiendo la celda fantasma fluida del original, techo y piso impermeables con deslizamiento. El suelo idealizado omite la capa límite de carretera. La proximidad de la salida o del techo puede influir sobre el resultado.

Aire de densidad constante 1.2 kg/m³, gravedad nula y sin viscosidad explícita. La disipación numérica y el escalonado afectan estelas y gradientes. La presión interna es auxiliar. El modelo no valida fuerzas ni predice porosidad lateral. Un ensayo independiente de porosidad requiere imponer una entrada perpendicular a una muestra de baranda y resolver aberturas con varias celdas por hueco, manteniendo fijas las demás condiciones.

Cada tick limita `dt` por `0.65 h / (max(|u|) + max(|v|))`. Los máximos se calculan por separado porque las dos componentes viven en caras distintas de la malla escalonada. La interfaz aplica además un máximo de 0,003 s físicos por paso. Se solicitan 30 actualizaciones físicas por segundo real y se descarta el atraso por encima de dos ticks. La interfaz muestra tiempo físico acumulado, FPS de renderizado, Hz de física y cociente medido entre tiempo físico y real. A 30 actualizaciones de 0,003 s se acumulan 0,09 s físicos por segundo real.

## Contratos para programar en paralelo
| Productor | Contrato | Consumidor |
|---|---|---|
| Geometría | `geometry(kind)` devuelve polígonos simples `[x,y]` en metros, con x hacia la salida e y hacia arriba | Máscara y sección central de cada malla 3D |
| Motor | new Tunnel(kind,speed), step(cap) devuelve dt efectivo, velocity(x,y) devuelve [u,v] en m/s; time y steps son de solo lectura para la UI | Reloj, pruebas y marcadores |
| Motor → GPU | texel j*NX+i guarda [u centrada,v centrada,1−m,s]; centrado por promedio de dos caras. La fila cero es el piso | View.update y shader |
| Interacción | cambios físicos crean un nuevo Tunnel; cambios visuales solo actualizan uniform, cámara o visibilidad | main.js |
| Marcadores | `reset(tunnel)` restaura la semilla para la misma densidad. `advance(tunnel,dt)` integra con RK2 y bilineal sobre el campo del paso. Se recorre la malla para rechazar segmentos que toquen celdas sólidas. | `Points` para las cabezas y `LineSegments` para las últimas 36 posiciones |
| Comparación | `TruckComparison` arranca B y C desde condiciones iniciales uniformes con las caras bloqueadas a cero. En cada avance ambos usan el menor `dt` admisible y se detienen a 0,600 s. | Dos mapas y métricas en el cuadro de comparación |

Para añadir una pieza, definir su perfil y su extensión transversal. Solo las piezas con material en z=0 entran en geometry. Ruedas, ventanas y largueros laterales se dibujan aparte. El voladizo aquí se idealiza como un tablero continuo transversal. Revisar esa hipótesis antes de representar un marco hueco real. El deflector es una cuña cerrada solidaria con la cabina. Una placa delgada con separación requeriría representar el hueco. Para cada cambio alternar máscara y perspectiva y comprobar que el rasterizado conserva las aberturas. El criterio de ocupación es el centro de celda dentro del polígono.

## Computación gráfica para exponer
La CPU calcula la malla con `Float32Array` y empaqueta cuatro canales por celda en una `DataTexture`. El vertex shader transforma cada vértice del plano por P·V·M y pasa UV al rasterizador. El fragment shader lee la textura con muestreo de vecino más próximo para conservar los límites de celda. Usa `length(d.rg)` para calcular la magnitud y el canal alfa para leer la máscara. Los uniforms definen modo, opacidad y escala fija de 0 a 16 m/s con cinco colores interpolados.

Las mallas procedurales trasladan los polígonos centrales a ambos lados de `z = 0` y unen los contornos mediante triángulos. Los contornos exteriores de cabina y deportivo se estrechan para dar volumen a los laterales. `MeshStandardMaterial` usa las normales de las caras, dos luces direccionales y una luz hemisférica. Para explicar iluminación en clase se puede relacionar la orientación de cada cara con el término difuso de Lambert, `max(0,n·l)`.

La cámara ortográfica conserva el tamaño aparente con la profundidad. En el corte, el mapa opaco mantiene los colores de la leyenda. En el túnel se usa proyección en perspectiva y `OrbitControls`. El plano y las estelas se dibujan después de la geometría opaca y consultan el búfer de profundidad. La inspección concentra la cámara en el vehículo. El bucle de render corre con `requestAnimationFrame` y la física usa su intervalo propio, como la separación entre actualización y dibujo de los ejercicios de clase.

Las estelas temporales unen posiciones sucesivas. Una línea de corriente se obtiene integrando direcciones en un único campo congelado. La comparación B/C utiliza el mismo mapa de color que el shader y calcula RMS vectorial en las celdas fluidas comunes. La divergencia, calculada con las velocidades de las caras, indica el residual de la proyección. El dominio 2D, la resolución y la ausencia de viscosidad explícita limitan las conclusiones aerodinámicas.

## Dos días de integración
| Hora local de Lima | Estudiante 1 · Física | Estudiante 2 · Geometría | Estudiante 3 · Gráficos e integración | Criterio de salida |
|---|---|---|---|---|
| Mié 2, mañana | Reproducir vacío, círculo y bloque; revisar caras | Acordar ejes y corte; verificar medidas relativas de fotos | Ejecutar ZIP en el segundo equipo; revisar textura y escala | Bloque y canal vacío pasan las pruebas |
| Mié 2, tarde | Medir divergencia y comparar máscaras | Revisar A y B con el corte central | Probar cámara, humo y mapa; integrar en main | A y B visibles y reiniciables |
| Jue 3, mañana | Repetir experimento B/C a igual tiempo | Revisar cuña y unión con cabina | Medir FPS y Hz en equipo del aula | Diferencia B/C reproducible, sin penetración |
| Jue 3, tarde | Escribir resultados y límites | Preparar visuales y explicar Lambert | Publicar, abrir en segundo equipo y grabar | URL pública, repositorio, video y ensayo de exposición |

Si el primer equipo no logra correr la física, usar la distribución compilada para aislar fallos de instalación. Si el rendimiento cae, medir primero; reducir a 120×60 conservando el dominio, actualizar H y los rótulos y repetir pruebas. Si la cuña desaparece al rasterizar, aumentar resolución o usar una cuña resuelta de dimensiones declaradas. Si el solver falla de forma persistente en la primera mañana, conservar un banco separado con flujo potencial alrededor de un cilindro, impermeabilidad radial y solución analítica conocida; restringirlo a esa geometría. Si falla la publicación usar dist y el servidor local como respaldo para exponer. Posponer presión, cálculo de fuerzas, lona, porosidad y segundo vehículo hasta cumplir la aceptación.

## Referencias
- Fuente y licencia del simulador: https://github.com/matthias-research/pages/blob/master/tenMinutePhysics/17-fluidSim.html
- Demo original: https://matthias-research.github.io/pages/tenMinutePhysics/17-fluidSim.html
- Video del autor: https://www.youtube.com/watch?v=iKAVRgIrUOU
- Documentación complementaria de Alberta: https://sites.ualberta.ca/~dnobes/Teaching_Section/Simulations/Fluid_Simulator/documentation.html
- Three.js: https://threejs.org/docs/ y https://threejs.org/examples/
- Despliegue estático de Vite: https://vite.dev/guide/static-deploy.html
