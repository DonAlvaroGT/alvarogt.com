// Bloques de color sintéticos, JPEG sin metadatos. test/ no se sirve en Pages.
const prefix = '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA4KCw0LCQ4NDA0QDw4RFiQXFhQUFiwgIRokNC43NjMuMjI6QVNGOj1OPjIySGJJTlZYXV5dOEVmbWVabFNbXVn/2wBDAQ8QEBYTFioXFypZOzI7WVlZWVlZWVlZWVlZWVlZWVlZWVlZWVlZWVlZWVlZWVlZWVlZWVlZWVlZWVlZWVlZWVn/';
export const azul = { mime: 'image/jpeg', alt: 'Rectángulo azul de prueba', base64: prefix +
  'wAARCAAQAZADASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAX/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAAAAX/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCEApJ4AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD/9k=' };
export const amarillo = { mime: 'image/jpeg', alt: 'Rectángulo amarillo de prueba', base64: prefix +
  'wAARCAAQACADASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAb/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFgEBAQEAAAAAAAAAAAAAAAAAAAUG/8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAwDAQACEQMRAD8ArAGVUwAH/9k=' };

// Conserva la cabecera de tamaño, pero invalida el escaneo JPEG.
const jpeg = Buffer.from(azul.base64, 'base64');
const sos = jpeg.indexOf(Buffer.from([0xff, 0xda]));
jpeg[sos + 4] = 0xff; // Número imposible de componentes en el escaneo.
export const roto = { ...azul, base64: jpeg.toString('base64') };
