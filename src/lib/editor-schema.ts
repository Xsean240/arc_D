import { getSchema } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { TextStyleKit } from '@tiptap/extension-text-style';
import Highlight from '@tiptap/extension-highlight';
import Image from '@tiptap/extension-image';

export const editorExtensions = [
  StarterKit.configure({ heading: { levels: [1, 2, 3] }, link: false }),
  TextStyleKit.configure({ lineHeight: false, backgroundColor: false }),
  Highlight.configure({ multicolor: true }),
  Image.configure({ allowBase64: false }),
];
export const editorSchema = getSchema(editorExtensions);
