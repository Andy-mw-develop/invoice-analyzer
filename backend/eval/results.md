Conjunto: 32 facturas ficticias (4 formatos × 4, cada una en PDF y escaneada).
Modelo de visión: `qwen3-vl:4b-instruct` vía Ollama.

**Aciertos por campo**

| | OCR + reglas | IA local | IA + reglas (producción) |
|---|---:|---:|---:|
| Proveedor | 94 % | 100 % | 100 % |
| NIF / NIT / VAT | 94 % | 100 % | 100 % |
| Nº de factura | 94 % | 100 % | 100 % |
| Fecha | 100 % | 100 % | 100 % |
| Base imponible | 97 % | 100 % | 100 % |
| Impuestos | 97 % | 100 % | 100 % |
| Total | 100 % | 100 % | 100 % |
| Moneda | 100 % | 100 % | 100 % |

**Resumen**

| | OCR + reglas | IA local | IA + reglas (producción) |
|---|---:|---:|---:|
| Aciertos (todos los campos) | **97 %** | **100 %** | **100 %** |
| — en PDF originales | 100 % | 100 % | 100 % |
| — en escaneos / fotos | 94 % | 100 % | 100 % |
| Facturas sin ningún error | 27 de 32 | 32 de 32 | 32 de 32 |
| Tiempo medio por factura | 199 ms | 2.1 s | 2.3 s |
